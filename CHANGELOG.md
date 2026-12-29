# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

While the major version is `0`, the public surface — content model, routes and
blueprints — may change in any minor release. See `docs/RELEASING.md`.

## [Unreleased]

### Added

- **Project posts.** Create projects with ordered text and image layers, managed
  in Kirby as a separate collection. Project tiles join the chronological feed
  and render their layers as an overlapping isometric stack.
- **Project image uploads.** Upload or select attached project images directly
  from an image layer in the Panel; project images use their own file template
  and alt-text metadata.
- **Floating nav.** The three corner widgets are one floating bar, with their
  panels opening upward out of it.
- **Interaction bubbles.** Tiles reveal circular actions on hover, scaling up
  with a short overshoot and staggering down the stack. Favouriting is stored
  per visitor in local storage — no account, no server round-trip — and an
  info bubble grows into a box holding the item's title, year and categories.
  Categories are a new field on projects and appear as pills on the tile's
  opposite edge.
- **Slideshow items.** A curated row can display a project as a sideways
  strip instead of a stack. Its height is fixed at a multiple of one column's
  width, which is what lets several slides share the row: each slide is
  height-constrained, so its width is its own aspect ratio times that height.
  Scrolls natively, with arrow bubbles that page by the visible width.
- **Curated front page.** A layout switch on the home blueprint's new
  Settings tab chooses between the chronological feed and a hand-ordered
  list. Curated mode renders exactly the items selected, in the order given,
  with everything else hidden and no pagination — a list that only changes
  when someone edits it does not need a cursor. Order controls the reading
  sequence, not placement: tiles are still packed shortest-column-first.
- **Configurable grid.** Column count and gap are Panel settings rather than
  constants. The per-tile column choice is generated from the column count so
  the two cannot drift apart, and the gap no longer affects how many columns
  there are.
- **Content sync.** `npm run content:pull` mirrors the server's content
  directory down to the local checkout and archives it as a dated tarball;
  `content:status` compares the two without touching either. Content is
  gitignored because a deploy hard-resets the server, so this is also the
  only backup of the artist's work. `content:push` exists for seeding or
  restoring and is a dry run unless forced.

### Fixed

- **PNGs with a broken sRGB profile no longer 500 the page.** Design tools
  embed an iCCP chunk that libpng blocklists; GD decodes the image but warns,
  and Kirby turns any PHP warning into a fatal, so generating a thumbnail took
  down the whole page. The profile is now stripped on upload — losslessly, by
  removing the chunk rather than re-encoding — and a one-off repair script
  (`tools/content/fix-icc-profiles.php`) cleans files uploaded earlier.
  Affected 18 of 34 PNGs on this site.
- **Project layers are sized and ordered individually.** Each layer takes its
  own image's height instead of stretching to the tallest in the stack, which
  left shorter images on a band of bare paper, and sits centred on the sheet
  behind it. Layers are ordered by the height they render at, so the largest
  sits at the back. Tile titles are gone for now.
- **Project layer stacks sit straight.** The layers were tilted with
  `rotateX` inside a `perspective`, which is a perspective projection: edges
  converge and each layer lands at a slightly different scale and on
  fractional pixels. They are now a parallel (axonometric) projection — equal
  offsets along one diagonal, no rotation — which is what "isometric" means.
- **The stack's drop shadow is no longer clipped.** `content-visibility: auto`
  on a placed tile implies `contain: paint`, which clips to the padding box,
  and the shadow's blur reached past it. The stack now reserves the fan plus
  the shadow's reach on all four sides.
- **Masonry columns land on whole pixels.** The column width was fractional,
  so every column after the first sat on a half-pixel and everything inside it
  rendered off the pixel grid, softening edges.

- **Panel uploads now go through the image pipeline.** Conversion and thumb
  pre-generation ran only in `Posts/Projects::create()`, which the Panel does
  not use, so Panel-uploaded files were never processed. Both now run from
  `file.create:after`/`file.replace:after`.

### Changed

- Kirby content under `development-site/content/` is no longer tracked. Provide
  or restore content separately when setting up a fresh checkout.

## [0.1.0] — 2026-11-24

First release. The site is a usable foundation: the artist can log in, post,
draw, and everything is deployable.

### Added

- **Stream.** Posts are Kirby pages in year buckets, ordered by the folder
  number so pagination never opens a content file. Image, text and link types,
  each its own template.
- **Feed.** Cursor-based pagination and column-masonry layout with
  shortest-column packing, infinite scroll, and `content-visibility` so an
  endlessly growing feed stays cheap to render.
- **Front-end authentication.** A `+` button that opens a login dialog when
  logged out and a composer when logged in. Both work without JavaScript.
- **Composer.** Create image, text and link posts, with uploads validated by
  real extension and sniffed content rather than the browser's Content-Type.
- **Images.** Thumbnails pre-generated on upload; HEIC converted on arrival,
  since Kirby excludes it from the thumbnail pipeline entirely. Format is
  detected from what the installed driver can actually write.
- **Drawing layer.** A pencil tool backed by Fabric, loaded on demand as a
  separate bundle. Saved drawings render as sanitised inline SVG, so visitors
  see them without downloading the editor.
- **Colour controls.** Per-visitor background and text colour, stored locally
  and applied before first paint.
- **Deployment.** `npm run deploy` builds locally, pushes, and updates the
  server over SSH. `docs/DEPLOYMENT.md` covers the full setup.
- **Documentation.** `docs/PLAN.md` records the architecture and the
  measurements behind it; `CLAUDE.md` records the traps worth knowing.

### Security

- CSRF validation on every mutating endpoint.
- Login throttling, session regeneration and a random failure delay, inherited
  from Kirby's own `Auth` rather than reimplemented.
- Drawing SVG sanitised before storage — it is inlined into every visitor's
  page, so it is treated as untrusted even though it comes from the artist.
- `.htaccess` blocks `content/`, `site/`, `storage/`, `kirby/`, `vendor/`, the
  Composer manifests and the unbundled front-end sources.

### Fixed

Bugs found by testing against a running site rather than by review:

- Posts created in the same second shared a sort number, and the feed cursor
  advances with `num < last` — so one post was silently and permanently
  skipped.
- Kirby's date field rounds to five minutes by default. Since the update hook
  recomputes the sort key from the date, the first Panel edit of any post
  moved it in the feed.
- `num: "{{ page.date.toDate('YmdHis') }}"` is silently wrong under this
  project's `intl` date handler, where `m` means *minute*: it produced
  `2026452018` instead of `20261120184500`.
- Nesting one gia component inside another made the outer one adopt the
  inner's refs, firing a phantom login on every new post.
- `$file->thumb()` returns a lazy object; without `->save()` pre-generation
  was a silent no-op.
- Deriving image tile heights from aspect ratio dropped the caption, so tiles
  overlapped by exactly the caption height.
- `$errors[null]` is a 500 on PHP 8.5 rather than a notice.

[Unreleased]: https://github.com/joh-sch/ristoavramovski.com-/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/joh-sch/ristoavramovski.com-/releases/tag/v0.1.0
