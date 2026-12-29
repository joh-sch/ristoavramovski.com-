<?php

namespace Risto\Stream;

use Kirby\Cms\Page;
use Kirby\Cms\Pages;
use Throwable;

/**
 * The hand-composed front page.
 *
 * Chronological mode derives the grid from `num` and the artist only chooses
 * dates and tile sizes. Curated mode instead reads an explicit, ordered list
 * off the home page: exactly those items, in exactly that order, and nothing
 * else.
 *
 * Note what this does NOT buy. The feed is packed shortest-column-first, so a
 * manual order controls the reading *sequence*, not where a tile physically
 * lands — gapless packing and deliberate placement cannot both be true. If
 * real composition is wanted later, that is a second layout path, not a
 * bigger list.
 *
 * There is no pagination here. Cursors exist because a new post arriving at
 * the head of a growing feed makes offsets duplicate or skip items; a list
 * that only changes when someone edits it has no such problem, and a curated
 * front page is tens of items rather than thousands.
 */
final class Curated
{
    public static function isActive(Page $home): bool
    {
        return $home->layoutMode()->value() === 'curated';
    }

    /**
     * The curated grid, as tile descriptions.
     *
     * Entries pointing at something deleted, unlisted or still a draft are
     * dropped rather than rendered as a hole.
     *
     * @return array<int, array{post: Page, span: int|null, display: string, slideHeight: float}>
     */
    public static function items(Page $home): array
    {
        $items = [];

        foreach ($home->curated()->toStructure() as $row) {
            $post = $row->item()->toPage();

            if ($post === null || $post->isListed() === false) {
                continue;
            }

            // Blank means "whatever the item's own tile size says", so one
            // post does not need its size maintained in two places.
            $span = (int) $row->span()->value();

            $height = (float) $row->slideHeight()->or(2)->value();

            $items[] = [
                'post'        => $post,
                'span'        => $span > 0 ? $span : null,
                'display'     => $row->display()->or('default')->value(),
                'slideHeight' => $height > 0 ? $height : 2.0,
            ];
        }

        return $items;
    }

    /**
     * Everything the Panel's picker may offer.
     *
     * Walked bucket by bucket rather than through `site.index`, which would
     * open every content file in the installation just to populate a select.
     */
    public static function selectable(): Pages
    {
        $pages = new Pages([]);

        foreach ([Projects::class, Stream::class] as $source) {
            try {
                $buckets = $source::buckets();
            } catch (Throwable) {
                // A missing root is not worth breaking the Panel over.
                continue;
            }

            foreach ($buckets as $bucket) {
                $pages->add($bucket->children()->listed());
            }
        }

        return $pages;
    }
}
