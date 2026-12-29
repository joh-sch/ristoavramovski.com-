<?php

$metaTitle       = $page->isHomePage() ? $site->title() : $page->title() . ' | ' . $site->title();
$metaDescription = $page->description()->or($site->description());

?>
<!doctype html>
<html lang="<?= $kirby->language()?->code() ?? 'en' ?>">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">

  <?php // Meta // ?>
  <title><?= esc($metaTitle) ?></title>
  <?php if ($metaDescription->isNotEmpty()): ?>
    <meta name="description" content="<?= esc($metaDescription, 'attr') ?>">
  <?php endif ?>
  <link rel="canonical" href="<?= $page->url() ?>">

  <?php // Open Graph // ?>
  <meta property="og:type" content="website">
  <meta property="og:title" content="<?= esc($metaTitle, 'attr') ?>">
  <meta property="og:url" content="<?= $page->url() ?>">
  <?php if ($metaDescription->isNotEmpty()): ?>
    <meta property="og:description" content="<?= esc($metaDescription, 'attr') ?>">
  <?php endif ?>

  <?php
    // Favicons — drop the assets into app/ and uncomment:
    // echo '<link rel="icon" href="' . url('app/favicon.svg') . '" type="image/svg+xml">';
  ?>

  <?php // Styles // ?>
  <?= css('app/styles/styles.css?v=' . RISTO_2026_VERSION) ?>

  <?php
    // Applies the visitor's saved colours before first paint. Doing this in
    // the bundle instead would flash the default palette, because the bundle
    // is deferred. Inline on purpose — if a Content-Security-Policy is added
    // later this needs a nonce.
  ?>
  <script>
    (function () {
      try {
        var t = JSON.parse(localStorage.getItem('risto.theme') || 'null');
        if (!t) return;
        var r = document.documentElement;
        if (t.paper) r.style.setProperty('--color-paper', t.paper);
        if (t.ink) r.style.setProperty('--color-ink', t.ink);
      } catch (e) {}
    })();
  </script>
</head>
<body data-page="<?= esc($page->id(), 'attr') ?>">

  <?php
    // Persistent chrome: everything here lives OUTSIDE #swup, so it survives
    // page transitions — and so SwupGiaPlugin never sees it. app.js mounts
    // this subtree separately. Global components belong in here.
  ?>
  <div id="chrome">
    <?php
      // The floating nav. A plain wrapper, never a component: gia resolves
      // refs across nested components, so a component here would adopt the
      // refs of every control inside it. See CLAUDE.md.
    ?>
    <nav class="toaster" aria-label="Site">
      <?php if (($showControls ?? true) === true) snippet('stream-controls/stream-controls') ?>
      <?php snippet('draw-controls/draw-controls') ?>
      <?php snippet('theme-controls/theme-controls') ?>
    </nav>

    <?php snippet('favourites/favourites') ?>
    <?php snippet('tile-info/tile-info') ?>
    <?php snippet('slideshow/slideshow') ?>
  </div>

  <?php // The saved drawing, flat SVG. Visible to everyone, costs no JS. ?>
  <?php snippet('drawing-layer/drawing-layer') ?>
