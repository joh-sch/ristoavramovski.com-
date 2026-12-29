<?php

/**
 * The stream.
 *
 * Calling $kirby->user() is load-bearing for caching, not just for the view:
 * it marks the response cookie-dependent, so anonymous visitors get cached
 * HTML and the artist always gets a fresh render. See docs/PLAN.md §1.1.
 *
 * Two ways to compose the grid. Chronological derives it from `num` and
 * paginates with a cursor; curated reads an explicit ordered list off this
 * page and renders all of it at once. Layout and packing live in the
 * stream-feed component either way.
 */

$user = $kirby->user();

if (Risto\Stream\Curated::isActive($page) === true) {
    $items      = Risto\Stream\Curated::items($page);
    $nextCursor = null;
} else {
    // ?cursor= is the no-JavaScript "older posts" path. Note that a query
    // string makes Kirby treat the page as uncacheable, which is correct
    // here: these are one-off deep links, not the hot path.
    $cursor = $kirby->request()->get('cursor');
    $feed   = $site->feed(is_string($cursor) ? $cursor : null);

    $items = [];

    foreach ($feed['posts'] as $post) {
        $items[] = ['post' => $post, 'span' => null, 'display' => 'default', 'slideHeight' => 2.0];
    }

    $nextCursor = $feed['nextCursor'];
}

?>
<?php snippet('header') ?>

<main id="swup" data-page-id="<?= esc($page->id(), 'attr') ?>" class="stream">

  <?php snippet('stream-feed/stream-feed', [
      'items'      => $items,
      'nextCursor' => $nextCursor,
      'columns'    => (int) $page->gridColumns()->or(4)->value(),
      'gap'        => $page->gridGap()->isEmpty() ? 16 : (int) $page->gridGap()->value(),
  ]) ?>
</main>

<?php snippet('footer') ?>
