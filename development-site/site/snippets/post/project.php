<?php /** @var Kirby\Cms\Page $post */ ?>

<?php
$layers = $post->layers()->toStructure();

/**
 * Rendered height of a layer, as a multiple of the tile's width.
 *
 * Every layer is laid out at the full width of the tile, so how tall one ends
 * up is decided by its image's aspect ratio alone — nothing here needs the
 * real pixel size. Text layers have no intrinsic ratio and sort to the front.
 */
$heightRatio = function ($layer): float {
    if ($layer->type()->value() !== 'image') {
        return 0.0;
    }

    $file = $layer->file()->toFile();

    if ($file === null || $file->template() !== 'project-image-file') {
        return 0.0;
    }

    $width = $file->width();

    return $width > 0 ? $file->height() / $width : 0.0;
};

/**
 * Tallest at the back, shortest at the front — a pile of sheets seen from the
 * front, biggest underneath. The layer drawn last is the backmost, since
 * z-index counts down from the first, so ascending height puts the tallest
 * there.
 */
$ordered = array_values($layers->values());
usort($ordered, fn ($a, $b) => $heightRatio($a) <=> $heightRatio($b));

$layerCount = count($ordered);
$stackDepth = min(max($layerCount - 1, 0), 3);
?>

<div class="tile__project">
  <div
    class="tile__project-stack"
    style="--project-layer-count: <?= esc((string) $layerCount, 'attr') ?>; --project-stack-depth: <?= esc((string) $stackDepth, 'attr') ?>">
    <?php foreach ($ordered as $index => $layer): ?>
      <?php $depth = min($index, $stackDepth); ?>
      <div
        class="tile__project-layer"
        style="--project-depth: <?= esc((string) $depth, 'attr') ?>; --project-index: <?= esc((string) $index, 'attr') ?>">
        <?php if ($layer->type()->value() === 'text'): ?>
          <div class="tile__project-text"><?= $layer->text()->kt() ?></div>
        <?php else: ?>
          <?php
            $file = $layer->file()->toFile();
            if ($file !== null && $file->template() !== 'project-image-file') {
              $file = null;
            }

            if ($file):
              $img = $file->lazyImg([
                  'width' => 1200,
                  'srcset' => option('risto.stream.tileWidths', [400, 800, 1200, 1600]),
              ]);
          ?>
            <figure class="tile__media">
              <?php snippet('lazy-img/lazy-img', [
                  'img' => $img,
                  'sizes' => '(min-width: 60rem) 33vw, 100vw',
                  'alt' => $file->alt()->value(),
              ]) ?>
            </figure>
          <?php endif ?>
        <?php endif ?>
      </div>
    <?php endforeach ?>
  </div>
</div>
