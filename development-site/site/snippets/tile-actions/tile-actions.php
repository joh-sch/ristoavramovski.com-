<?php

/**
 * The interaction bubbles revealed when a tile is hovered.
 *
 * Plain markup, no component. Behaviour is delegated from chrome-level
 * components, because gia would let StreamFeed adopt the refs of anything
 * componentised in here — see CLAUDE.md.
 *
 * Each bubble carries its index so the stagger can be expressed in CSS
 * without a rule per position, and so does each category tag.
 *
 * @var Kirby\Cms\Page $post
 */

$id         = $post->id();
$categories = $post->categories()->split(',');

$actions = [
    [
        'icon'  => 'heart',
        'class' => 'tile-actions__bubble--favourite',
        'label' => 'Add to favourites',
        'attr'  => 'data-favourite="' . esc($id, 'attr') . '"',
        'state' => 'aria-pressed="false"',
    ],
    [
        'icon'  => 'info',
        'class' => 'tile-actions__bubble--info',
        'label' => 'Show details',
        'attr'  => 'data-info="' . esc($id, 'attr') . '" aria-controls="info-' . esc($id, 'attr') . '"',
        // Expanded rather than pressed: this one reveals a region.
        'state' => 'aria-expanded="false"',
    ],
];

?>

<div class="tile-actions" aria-label="Item actions">
  <?php foreach ($actions as $index => $action): ?>
    <button
      type="button"
      <?= $action['attr'] ?>
      class="tile-actions__bubble <?= esc($action['class'], 'attr') ?>"
      style="--bubble-index: <?= esc((string) $index, 'attr') ?>"
      <?= $action['state'] ?>
      aria-label="<?= esc($action['label'], 'attr') ?>">
      <?php snippet('tile-actions/icon-' . $action['icon']) ?>
      <?php if ($action['icon'] === 'info') snippet('tile-actions/icon-close') ?>
    </button>
  <?php endforeach ?>
</div>

<?php if ($categories !== []): ?>
  <?php
    // Mirror of the action bubbles on the other edge: same reveal, same
    // stagger, read rather than pressed. Labels, so pills rather than circles.
  ?>
  <ul class="tile-tags" aria-label="Categories">
    <?php foreach ($categories as $index => $category): ?>
      <li
        class="tile-tags__tag"
        style="--bubble-index: <?= esc((string) $index, 'attr') ?>"><?= esc($category) ?></li>
    <?php endforeach ?>
  </ul>
<?php endif ?>

<?php
  // The box the info bubble grows into. Anchored to the same corner as the
  // bubble and rendered server-side, so there is nothing to build at the
  // moment it is asked for.
  //
  // Not `hidden`: display:none cannot be transitioned, and the point of this
  // one is the growing. Visibility does the same job for assistive tech while
  // still animating, and the box holds no focusable content.
?>
<?php
  // Which bubble in the stack opens this, so the box can start from that
  // bubble rather than from the top of the column.
  $infoIndex = array_search('info', array_column($actions, 'icon'), true);
?>
<div
  id="info-<?= esc($id, 'attr') ?>"
  class="tile-info"
  style="--info-index: <?= esc((string) (int) $infoIndex, 'attr') ?>">
  <div class="tile-info__content">
    <h2 class="tile-info__title"><?= esc($post->title()->value()) ?></h2>

    <?php if ($post->date()->isNotEmpty()): ?>
      <p class="tile-info__meta"><?= esc($post->date()->toDate('yyyy')) ?></p>
    <?php endif ?>

    <?php if ($categories !== []): ?>
      <p class="tile-info__meta"><?= esc(implode(', ', $categories)) ?></p>
    <?php endif ?>
  </div>
</div>
