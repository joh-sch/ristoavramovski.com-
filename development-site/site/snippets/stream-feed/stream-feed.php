<?php

/**
 * The feed: a column-masonry grid plus the sentinel that pulls in older posts.
 *
 * Renders as an ordinary flow without JavaScript — the masonry layout is an
 * enhancement, not a requirement, and the "Older posts" link below works on
 * its own.
 *
 * @var array<int, array{post: Kirby\Cms\Page, span: int|null}> $items
 * @var string|null $nextCursor
 * @var int|null $columns
 * @var int|null $gap
 */

$items      = $items ?? [];
$nextCursor = $nextCursor ?? null;
$columns    = max(1, (int) ($columns ?? 4));
$gap        = max(0, (int) ($gap ?? 16));

?>

<div
  g-component="StreamFeed"
  g-options  ='<?= json_encode((object) [
      'feedUrl' => url('_api/feed'),
      'cursor'  => $nextCursor,
      'columns' => $columns,
      'gap'     => $gap,
  ]) ?>'
  class      ="stream-feed">

  <div g-ref="grid" class="stream-feed__grid">
    <?php foreach ($items as $item): ?>
      <?php snippet('post/tile', [
          'post'    => $item['post'],
          'span'    => $item['span'],
          'display' => $item['display'] ?? 'default',
          'slideHeight' => $item['slideHeight'] ?? 2.0,
      ]) ?>
    <?php endforeach ?>
  </div>

  <?php if ($items === []): ?>
    <p class="stream-feed__empty">
      <?= kirby()->user() ? 'Nothing here yet — use + to add the first post.' : 'Nothing here yet.' ?>
    </p>
  <?php endif ?>

  <?php if ($nextCursor !== null): ?>
    <div g-ref="sentinel" class="stream-feed__sentinel" aria-hidden="true"></div>

    <?php // The no-JS path, and a fallback if the observer never fires. ?>
    <p g-ref="more" class="stream-feed__more">
      <a href="?cursor=<?= esc($nextCursor, 'attr') ?>" data-no-swup>Older posts</a>
    </p>
  <?php endif ?>

  <p g-ref="status" class="stream-feed__status" role="status" aria-live="polite" hidden></p>

</div>
