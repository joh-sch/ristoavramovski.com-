#!/usr/bin/env php
<?php

/**
 * One-off repair for PNGs uploaded before the profile check existed.
 *
 *   php tools/content/fix-icc-profiles.php                    report only
 *   php tools/content/fix-icc-profiles.php --apply            rewrite them
 *   php tools/content/fix-icc-profiles.php --content=PATH     point elsewhere
 *
 * `file.create:after` now strips broken sRGB profiles as uploads arrive, but
 * every PNG already in the content directory predates that hook. This walks
 * them once and applies the same fix.
 *
 * Deliberately standalone: no Kirby bootstrap, and the only dependency is the
 * plugin's Images.php, pulled in directly. A repair that has to run on the
 * server *before* the fix is deployed there cannot require the fix to already
 * be deployed — so this and Images.php can be copied to a temp directory and
 * run against any content tree, leaving the checkout untouched.
 *
 * The detection and stripping live in Images.php, not here. One definition.
 */

$options = [];

foreach (array_slice($argv, 1) as $arg) {
    if (preg_match('/^--([a-z-]+)(?:=(.*))?$/', $arg, $m) === 1) {
        $options[$m[1]] = $m[2] ?? true;
    }
}

$apply = isset($options['apply']);
$root  = dirname(__DIR__, 2);

$images  = $options['images']  ?? $root . '/development-site/site/plugins/stream/src/Images.php';
$content = $options['content'] ?? $root . '/development-site/content';

// Alongside this script, as when both are copied to a temp directory.
if (is_file($images) === false) {
    $images = __DIR__ . '/Images.php';
}

if (is_file($images) === false) {
    fwrite(STDERR, "Could not find Images.php — pass --images=PATH\n");
    exit(1);
}

if (is_dir($content) === false) {
    fwrite(STDERR, "Not a directory: {$content} — pass --content=PATH\n");
    exit(1);
}

require $images;

$files = new RecursiveIteratorIterator(
    new RecursiveDirectoryIterator($content, FilesystemIterator::SKIP_DOTS)
);

$scanned = 0;
$found   = [];

foreach ($files as $file) {
    if ($file->isFile() === false || strtolower($file->getExtension()) !== 'png') {
        continue;
    }

    $scanned++;

    if (Risto\Stream\Images::hasStrippableIccProfile($file->getPathname()) === true) {
        $found[] = $file->getPathname();
    }
}

printf("\n  content : %s\n  scanned : %d PNG(s)\n  strippable : %d\n\n", $content, $scanned, count($found));

if ($found === []) {
    echo "  Nothing to do.\n\n";
    exit(0);
}

$relative = static fn (string $path): string => str_replace(rtrim($content, '/') . '/', '', $path);

if ($apply === false) {
    foreach ($found as $path) {
        echo '    - ' . $relative($path) . "\n";
    }

    echo "\n  Report only. Re-run with --apply to strip these profiles.\n\n";
    exit(0);
}

$fixed  = 0;
$failed = 0;

foreach ($found as $path) {
    $before = filesize($path);

    if (Risto\Stream\Images::stripIccProfile($path) === true) {
        $fixed++;
        printf("    ✔ %s  (%d → %d bytes)\n", $relative($path), $before, filesize($path));
    } else {
        $failed++;
        printf("    ✖ %s  (left unchanged)\n", $relative($path));
    }
}

printf("\n  fixed: %d   failed: %d\n", $fixed, $failed);

// Thumbnails were derived from the old bytes and are keyed by modification
// time, so they are stale now. Kirby regenerates them on demand once removed.
$media = dirname(rtrim($content, '/')) . '/media/pages';

if (is_dir($media) === true) {
    exec('rm -rf ' . escapeshellarg($media));
    echo "  cleared " . $media . "\n";
}

echo "\n";
