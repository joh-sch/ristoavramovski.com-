#!/usr/bin/env node

/**
 * Syncs the Kirby content directory between this machine and the server.
 *
 *   npm run content:pull       mirror the server's content down to here
 *   npm run content:push       send local content up (dry run unless --force)
 *   npm run content:snapshot   archive the current local content
 *   npm run content:status     compare both sides without changing anything
 *
 * THE INVARIANT: content flows server → local, code flows local → server, and
 * the two never cross.
 *
 * Posts, projects and the drawing are created by the artist ON THE SERVER and
 * are gitignored — see the content section of .gitignore. A deploy hard-resets
 * the server to the remote branch, so anything tracked would be overwritten on
 * every deploy; that is why content is data rather than source. The flip side
 * is that nothing brings it back here, which is what this script is for.
 *
 * Configuration is shared with the deploy tool: tools/deploy/deploy.config.json
 * already names the host, port and path. An optional "content" key overrides
 * the snapshot directory and how many snapshots to retain.
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { execFileSync, execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const CONFIG_PATH = path.join(__dirname, '../deploy/deploy.config.json');

const LOCAL_CONTENT = path.join(ROOT, 'development-site/content');

/**
 * A file that must exist on both sides before a mirror is allowed to run.
 *
 * rsync --delete against an empty or wrong source directory does not fail, it
 * succeeds at deleting everything. site.txt is tracked in git and therefore
 * present in any real checkout, so its absence means the path is wrong or the
 * checkout is broken — never that the content is legitimately empty.
 */
const SENTINEL = 'site.txt';

/**
 * Kirby writes .lock files while a page is open in the Panel, and macOS litters
 * directories with .DS_Store and AppleDouble files. None of it is content.
 */
const EXCLUDES = ['.lock', '.DS_Store', '._*', '.git'];

// ─── output ──────────────────────────────────────────────────────────────────

const step = (msg) => console.log(`\n  ${msg}`);
const ok = (msg) => console.log(`  ✔  ${msg}`);
const warn = (msg) => console.log(`  ⚠  ${msg}`);
const info = (msg) => console.log(`     ${msg}`);

function abort(msg) {
  console.error(`\n  ✖  ${msg}\n`);
  process.exit(1);
}

// ─── config ──────────────────────────────────────────────────────────────────

function config() {
  if (fs.existsSync(CONFIG_PATH) === false) {
    abort(
      'No deploy config found — this tool shares it.\n\n' +
      '     cp tools/deploy/deploy.config.example.json tools/deploy/deploy.config.json\n\n' +
      '     then fill in host, path, branch and url.',
    );
  }

  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

  for (const key of ['host', 'path']) {
    if (!cfg[key] || String(cfg[key]).includes('example')) {
      abort(`deploy.config.json: "${key}" is still a placeholder.`);
    }
  }

  const content = cfg.content || {};

  return {
    port: 22,
    ...cfg,
    content: {
      snapshotDir: '.content-snapshots',
      keep: 10,
      ...content,
    },
  };
}

const remoteContent = (cfg) => `${cfg.path}/development-site/content`;
const snapshotDir = (cfg) => path.resolve(ROOT, cfg.content.snapshotDir);

// ─── shell ───────────────────────────────────────────────────────────────────

function ssh(cfg, script) {
  return execFileSync('ssh', ['-p', String(cfg.port), cfg.host, 'bash -se'], {
    input: `set -euo pipefail\n${script}\n`,
    stdio: ['pipe', 'pipe', 'inherit'],
    encoding: 'utf8',
  });
}

function confirm(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  return new Promise((resolve) => {
    rl.question(`\n  ${question} [y/N] `, (answer) => {
      rl.close();
      resolve(/^y(es)?$/i.test(answer.trim()));
    });
  });
}

// ─── rsync ───────────────────────────────────────────────────────────────────

/**
 * Deliberately not -a. The archive flag implies -o/-g, which try to preserve
 * numeric owner and group; on shared hosting those ids mean nothing locally and
 * rsync cannot apply them anyway, so it only produces noise. -rlptz keeps what
 * actually matters: recursion, symlinks, permissions and timestamps.
 */
const BASE_FLAGS = ['-rlptz'];

function rsyncArgs(cfg, { from, to, dryRun, verbose }) {
  const args = [...BASE_FLAGS, '--delete'];

  if (dryRun) args.push('--dry-run');
  // Apple still ships rsync 2.6.9, which has no --info=progress2. -P is the
  // portable way to get resumable transfers and a progress readout, and it is
  // what makes a half-finished 100MB video pick up where it left off.
  if (verbose) args.push('--partial', '--progress');
  args.push('--verbose');

  for (const pattern of EXCLUDES) args.push('--exclude', pattern);

  args.push('-e', `ssh -p ${cfg.port}`);
  // Trailing slashes are load-bearing: "content/" means the contents of
  // content, not the directory itself. Without them rsync would nest the
  // source inside the destination on every run.
  args.push(`${from}/`, `${to}/`);

  return args;
}

function runRsync(args, { capture = false } = {}) {
  return execFileSync('rsync', args, {
    cwd: ROOT,
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

/**
 * rsync 2.6.9 prints "deleting path"; 3.x with --itemize-changes prints
 * "*deleting path". The client's version decides, and the client here may be
 * either, so both forms are matched.
 */
function parseDryRun(output) {
  const lines = output.split('\n');
  const deletions = [];
  const transfers = [];

  for (const line of lines) {
    const trimmed = line.trim();

    if (/^\*?deleting\s+/.test(trimmed)) {
      deletions.push(trimmed.replace(/^\*?deleting\s+/, ''));
      continue;
    }

    // Skip rsync's own chatter and bare directory entries — a directory is
    // listed on every run whether or not anything inside it changed.
    if (trimmed === '' || trimmed === './') continue;
    if (/^(sending|receiving|sent|total size|building file list|created directory)/.test(trimmed)) continue;
    if (/^$/.test(trimmed) || trimmed.endsWith('/')) continue;

    transfers.push(trimmed);
  }

  return { deletions, transfers };
}

function rsyncVersion() {
  try {
    const out = execSync('rsync --version', { encoding: 'utf8' });
    const match = out.match(/version\s+(\d+)\.(\d+)/);
    return match ? { major: Number(match[1]), minor: Number(match[2]) } : null;
  } catch {
    return null;
  }
}

// ─── guards ──────────────────────────────────────────────────────────────────

function assertRemoteIntact(cfg) {
  const target = `${remoteContent(cfg)}/${SENTINEL}`;
  const out = ssh(cfg, `[ -f "${target}" ] && echo present || echo missing`).trim();

  if (out !== 'present') {
    abort(
      `The server has no ${SENTINEL} at:\n` +
      `       ${remoteContent(cfg)}\n\n` +
      '     Refusing to mirror from it — with --delete that would erase the\n' +
      '     local content rather than sync it. Check "path" in deploy.config.json.',
    );
  }
}

function assertLocalIntact() {
  if (fs.existsSync(path.join(LOCAL_CONTENT, SENTINEL)) === false) {
    abort(
      `No ${SENTINEL} in development-site/content.\n\n` +
      '     Refusing to push — with --delete that would erase the server\'s content.',
    );
  }
}

// ─── snapshots ───────────────────────────────────────────────────────────────

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');

  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
         `-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function snapshot(cfg, { label = '' } = {}) {
  const dir = snapshotDir(cfg);
  fs.mkdirSync(dir, { recursive: true });

  const name = `content-${timestamp()}${label ? `-${label}` : ''}.tar.gz`;
  const file = path.join(dir, name);

  execFileSync('tar', ['-czf', file, '-C', path.join(ROOT, 'development-site'), 'content'], {
    stdio: 'inherit',
    // bsdtar on macOS otherwise writes AppleDouble ._ entries for extended
    // attributes, which bloat the archive and confuse it on extraction.
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  });

  const size = (fs.statSync(file).size / 1024 / 1024).toFixed(1);
  ok(`Snapshot ${name} (${size} MB)`);

  prune(cfg);

  return file;
}

function prune(cfg) {
  const dir = snapshotDir(cfg);
  const keep = Number(cfg.content.keep);

  if (!Number.isFinite(keep) || keep <= 0) return;

  const archives = fs.readdirSync(dir)
    .filter((f) => /^content-.*\.tar\.gz$/.test(f))
    .sort()
    .reverse();

  for (const stale of archives.slice(keep)) {
    fs.unlinkSync(path.join(dir, stale));
    info(`pruned ${stale}`);
  }
}

function latestSnapshot(cfg) {
  const dir = snapshotDir(cfg);

  if (fs.existsSync(dir) === false) return null;

  const archives = fs.readdirSync(dir)
    .filter((f) => /^content-.*\.tar\.gz$/.test(f))
    .sort()
    .reverse();

  return archives[0] || null;
}

// ─── reporting ───────────────────────────────────────────────────────────────

function summarise({ deletions, transfers }, { deleteLabel, max = 15 }) {
  if (deletions.length === 0 && transfers.length === 0) return false;

  if (transfers.length > 0) {
    info(`${transfers.length} file(s) to copy`);
    for (const f of transfers.slice(0, max)) console.log(`       + ${f}`);
    if (transfers.length > max) console.log(`       … and ${transfers.length - max} more`);
  }

  if (deletions.length > 0) {
    console.log();
    info(`${deletions.length} file(s) to ${deleteLabel}`);
    for (const f of deletions.slice(0, max)) console.log(`       - ${f}`);
    if (deletions.length > max) console.log(`       … and ${deletions.length - max} more`);
  }

  return true;
}

// ─── derived state ───────────────────────────────────────────────────

/**
 * Three things are computed from content and cached outside it. Kirby keeps
 * them current through page.create/update/delete hooks — but rsync is not
 * Kirby, so a sync changes the content underneath all three without any hook
 * firing. Each one has to be invalidated by hand afterwards.
 *
 *   feed-index.json  the feed's running order. Lives in storage/ (gitignored,
 *                    never synced), so after a pull it still lists the posts
 *                    the OLD content had. Every row then resolves to a page
 *                    that is not there, every row is skipped, and the feed
 *                    renders empty — a pull appears to have deleted the site.
 *                    Writing the .dirty marker is the documented invalidation:
 *                    FeedIndex::read() returns null while it exists, and the
 *                    next request rebuilds from what is actually on disk.
 *
 *   storage/cache    rendered HTML. A cached home page outlives the content it
 *                    was rendered from.
 *
 *   media/pages      thumbnails, keyed by their options. A stale one outlives
 *                    the image it came from.
 */
const DERIVED = {
  dirty: 'development-site/storage/feed-index.dirty',
  cache: 'development-site/storage/cache',
  media: 'development-site/media/pages',
};

function invalidateLocal() {
  const dirty = path.join(ROOT, DERIVED.dirty);

  fs.mkdirSync(path.dirname(dirty), { recursive: true });
  fs.writeFileSync(dirty, String(Math.floor(Date.now() / 1000)));
  ok('Feed index marked for rebuild');

  for (const [label, rel] of [['page cache', DERIVED.cache], ['thumbnails', DERIVED.media]]) {
    const target = path.join(ROOT, rel);

    if (fs.existsSync(target)) {
      // The cache directory itself must survive — Kirby expects to be able to
      // write into it without creating it first.
      for (const entry of fs.readdirSync(target)) {
        fs.rmSync(path.join(target, entry), { recursive: true, force: true });
      }

      ok(`Cleared ${label}`);
    }
  }
}

function invalidateRemote(cfg) {
  ssh(cfg, `
    cd "${cfg.path}"
    mkdir -p development-site/storage
    date +%s > development-site/storage/feed-index.dirty
    rm -rf development-site/storage/cache/* || true
    rm -rf development-site/media/pages || true
  `);

  ok('Server feed index, cache and thumbnails invalidated');
}

// ─── commands ────────────────────────────────────────────────────────────────

async function pull(cfg, flags) {
  step(`Reading ${cfg.host}…`);
  assertRemoteIntact(cfg);
  ok('Server content looks intact');

  fs.mkdirSync(LOCAL_CONTENT, { recursive: true });

  const from = `${cfg.host}:${remoteContent(cfg)}`;
  const to = LOCAL_CONTENT;

  step('Checking what would change…');

  const plan = parseDryRun(
    runRsync(rsyncArgs(cfg, { from, to, dryRun: true, verbose: false }), { capture: true }),
  );

  if (summarise(plan, { deleteLabel: 'delete locally' }) === false) {
    ok('Content already in sync');

    // Invalidate anyway rather than returning early. Matching content does not
    // prove the derived state matches it — an earlier sync, a manual rsync or
    // an edit made straight on disk all change content without Kirby noticing.
    // A rebuild is cheap; a feed that renders empty because the index still
    // lists deleted pages costs an afternoon of debugging.
    step('Invalidating derived state…');
    invalidateLocal();
    console.log();
    return;
  }

  // Deletions are expected on a mirror (the artist deletes posts too), but they
  // are the only irreversible half of the operation, so they get a prompt.
  if (plan.deletions.length > 0 && flags.yes === false) {
    const go = await confirm(
      `Mirror the server down, deleting ${plan.deletions.length} local file(s)?`,
    );

    if (go === false) {
      warn('Cancelled — nothing changed.');
      console.log();
      return;
    }
  }

  step('Pulling…');
  runRsync(rsyncArgs(cfg, { from, to, dryRun: false, verbose: true }));
  ok('Content mirrored from the server');

  // After a successful mirror, local content IS the server's content — so the
  // archive taken now is a dated backup of the server, which is the only copy
  // of the artist's work that exists anywhere else.
  step('Archiving…');
  snapshot(cfg);

  step('Invalidating derived state…');
  invalidateLocal();

  const changed = execSync('git status --porcelain development-site/content', {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim();

  if (changed !== '') {
    console.log();
    warn('Tracked system pages changed on the server:');
    for (const line of changed.split('\n')) console.log(`       ${line.trim()}`);
    info('These are structure, not data — review and commit them.');
  }

  console.log();
}

async function push(cfg, flags) {
  assertLocalIntact();

  step(`Comparing against ${cfg.host}…`);
  assertRemoteIntact(cfg);

  const from = LOCAL_CONTENT;
  const to = `${cfg.host}:${remoteContent(cfg)}`;

  const plan = parseDryRun(
    runRsync(rsyncArgs(cfg, { from, to, dryRun: true, verbose: false }), { capture: true }),
  );

  if (summarise(plan, { deleteLabel: 'delete ON THE SERVER' }) === false) {
    ok('Server already matches local — nothing to do');
    console.log();
    return;
  }

  if (flags.force === false) {
    console.log();
    warn('Dry run only. Nothing was sent.');
    info('Pushing overwrites the artist\'s work with this machine\'s copy.');
    info('If that is genuinely what you want: npm run content:push -- --force');
    console.log();
    return;
  }

  console.log();
  warn(`This will overwrite content on ${cfg.host}`);
  info(`and delete ${plan.deletions.length} file(s) there permanently.`);

  if (flags.yes === false) {
    const go = await confirm('Type y to push local content to the server:');

    if (go === false) {
      warn('Cancelled — nothing changed.');
      console.log();
      return;
    }
  }

  step('Pushing…');
  runRsync(rsyncArgs(cfg, { from, to, dryRun: false, verbose: true }));
  ok('Server content replaced with the local copy');

  step('Invalidating derived state on the server…');
  invalidateRemote(cfg);

  console.log();
}

function status(cfg) {
  step(`${cfg.host}:${remoteContent(cfg)}`);

  const remote = ssh(cfg, `
    cd "${remoteContent(cfg)}"
    echo "posts    : $(find stream -mindepth 2 -maxdepth 2 -type d 2>/dev/null | wc -l | tr -d ' ')"
    echo "projects : $(find projects -mindepth 2 -maxdepth 2 -type d 2>/dev/null | wc -l | tr -d ' ')"
    echo "size     : $(du -sh . 2>/dev/null | cut -f1)"
  `);

  console.log(remote.split('\n').filter(Boolean).map((l) => `     ${l}`).join('\n'));

  step('local');

  const count = (dir) => {
    const base = path.join(LOCAL_CONTENT, dir);
    if (fs.existsSync(base) === false) return 0;

    return fs.readdirSync(base, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .reduce((total, year) => total + fs.readdirSync(path.join(base, year.name), { withFileTypes: true })
        .filter((e) => e.isDirectory()).length, 0);
  };

  let size = 'unknown';

  try {
    size = execSync(`du -sh "${LOCAL_CONTENT}"`, { encoding: 'utf8' }).split('\t')[0].trim();
  } catch { /* du is advisory here */ }

  console.log(`     posts    : ${count('stream')}`);
  console.log(`     projects : ${count('projects')}`);
  console.log(`     size     : ${size}`);

  step('snapshots');

  const latest = latestSnapshot(cfg);
  console.log(`     latest   : ${latest || 'none yet'}`);
  console.log(`     keeping  : ${cfg.content.keep}`);

  step('drift');

  assertRemoteIntact(cfg);

  const plan = parseDryRun(
    runRsync(rsyncArgs(cfg, {
      from: `${cfg.host}:${remoteContent(cfg)}`,
      to: LOCAL_CONTENT,
      dryRun: true,
      verbose: false,
    }), { capture: true }),
  );

  if (plan.deletions.length === 0 && plan.transfers.length === 0) {
    console.log('     in sync');
  } else {
    console.log(`     ${plan.transfers.length} file(s) to pull, ${plan.deletions.length} local file(s) stale`);
    info('run: npm run content:pull');
  }

  console.log();
}

// ─── run ─────────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const command = argv.find((a) => a.startsWith('-') === false) || 'pull';

const flags = {
  force: argv.includes('--force'),
  yes: argv.includes('--yes') || argv.includes('-y'),
};

const cfg = config();

const version = rsyncVersion();

if (version && version.major < 3) {
  warn(`rsync ${version.major}.${version.minor} — Apple's build is from 2006.`);
  info('It works, but `brew install rsync` is noticeably faster on large trees.');
}

(async () => {
  try {
    if (command === 'pull') await pull(cfg, flags);
    else if (command === 'push') await push(cfg, flags);
    else if (command === 'snapshot') { step('Archiving local content…'); snapshot(cfg, { label: 'manual' }); console.log(); }
    else if (command === 'status') status(cfg);
    else abort(`Unknown command "${command}". Use: pull | push | snapshot | status`);
  } catch (err) {
    abort(err.message || String(err));
  }
})();
