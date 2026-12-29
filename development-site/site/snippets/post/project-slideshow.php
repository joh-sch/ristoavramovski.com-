<?php

/**
 * A project shown as a sideways strip rather than a stack.
 *
 * The container's width comes from the curated span; its height is fixed, at
 * a multiple of ONE column's width. That is the whole trick: because every
 * slide is `height: 100%; width: auto`, a slide's width works out as its own
 * aspect ratio times that height. Wide images take more room, tall ones less,
 * and how many are visible at once falls out of the arithmetic instead of
 * being declared. Deriving height from the container's width instead would
 * put exactly one slide on screen, which is the thing to avoid.
 *
 * The column width is only known to the masonry, which publishes it as
 * --column-width on the grid. Before the layout runs, the fallback below
 * applies and the strip is simply a sensible default height.
 *
 * The height comes from the curated row rather than from the project: it is a
 * placement decision, made where the choice to show a slideshow at all is
 * made, and the same project may want a different height in a different spot.
 *
 * @var Kirby\Cms\Page $post
 * @var float|null $slideHeight
 */

$layers = $post->layers()->toStructure();
$ratio  = isset($slideHeight) ? (float) $slideHeight : 2.0;
$ratio  = $ratio > 0 ? $ratio : 2.0;

$slides = [];

foreach ($layers as $layer) {
    if ($layer->type()->value() !== 'image') {
        continue;
    }

    $file = $layer->file()->toFile();

    if ($file === null || $file->template() !== 'project-image-file') {
        continue;
    }

    $slides[] = $file;
}

if ($slides === []) return;

?>

<div class="slideshow" style="--slide-ratio: <?= esc((string) $ratio, 'attr') ?>">

  <?php
    // A plain scroller: trackpad, touch and shift+wheel all drive it, and it
    // keeps working with the bundle absent. The arrows only script what is
    // already possible by hand.
  ?>
  <ul class="slideshow__track" g-ref-ignore>
    <?php foreach ($slides as $file): ?>
      <li class="slideshow__slide">
        <?php snippet('lazy-img/lazy-img', [
            'img' => $file->lazyImg([
                'width'  => 1200,
                'srcset' => option('risto.stream.tileWidths', [400, 800, 1200, 1600]),
            ]),
            'sizes' => '(min-width: 60rem) 50vw, 100vw',
            'alt'   => $file->alt()->value(),
        ]) ?>
      </li>
    <?php endforeach ?>
  </ul>

  <button
    type="button"
    data-slide="prev"
    class="slideshow__arrow slideshow__arrow--prev"
    aria-label="Previous slides">
    <?php snippet('tile-actions/icon-chevron') ?>
  </button>

  <button
    type="button"
    data-slide="next"
    class="slideshow__arrow slideshow__arrow--next"
    aria-label="Next slides">
    <?php snippet('tile-actions/icon-chevron') ?>
  </button>

</div>
