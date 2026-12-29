<?php

use Kirby\Cms\App as Kirby;
use Risto\Stream\Feed;
use Risto\Stream\Stream;

// Paths are relative: load() resolves them against the base dir argument.
load([
    'Risto\\Stream\\Curated' => 'src/Curated.php',
    'Risto\\Stream\\Drawing' => 'src/Drawing.php',
    'Risto\\Stream\\Feed'   => 'src/Feed.php',
    'Risto\\Stream\\FeedIndex' => 'src/FeedIndex.php',
    'Risto\\Stream\\Images' => 'src/Images.php',
    'Risto\\Stream\\Posts'  => 'src/Posts.php',
    'Risto\\Stream\\Projects' => 'src/Projects.php',
    'Risto\\Stream\\Stream' => 'src/Stream.php',
], __DIR__);

Kirby::plugin('risto/stream', [

    'routes' => [
        [
            'pattern' => 'projects/(:any)',
            'method' => 'GET',
            'action' => function (string $slug) {
                $root = page('projects');

                if ($root === null) {
                    return null;
                }

                foreach ($root->children() as $bucket) {
                    $project = $bucket->children()->listed()
                        ->filter(fn ($candidate) => $candidate->slug() === $slug)
                        ->first();

                    if ($project !== null) {
                        return $project->render();
                    }
                }

                return null;
            },
        ],
    ],

    'pageMethods' => [
        /**
         * Is this page one of the stream's post types?
         */
        'isStreamPost' => function (): bool {
            return Stream::isPost($this);
        },
    ],

    'hooks' => [
        /**
         * Uploads reach the content directory by two different routes: the
         * composer, which runs them through Posts/Projects::create(), and the
         * Panel, which does not. A hook is the only place that catches both —
         * every project image already on this site arrived via the Panel and
         * was therefore never processed at all.
         */
        'file.create:after' => function ($file) {
            \Risto\Stream\Images::sanitiseProfile($file);
        },
        'file.replace:after' => function ($newFile) {
            \Risto\Stream\Images::sanitiseProfile($newFile);
        },
        'page.create:before' => function ($page) {
            if (Stream::isPost($page) === true
                || $page->intendedTemplate()->name() === 'project'
            ) {
                \Risto\Stream\FeedIndex::markDirty();
            }

            if ($page->intendedTemplate()->name() === 'project') {
                foreach (\Risto\Stream\Projects::buckets() as $bucket) {
                    foreach ($bucket->childrenAndDrafts() as $project) {
                        if ($project->slug() === $page->slug()) {
                            throw new \Kirby\Exception\DuplicateException(
                                message: 'That project slug is already in use.'
                            );
                        }
                    }
                }
            }
        },
        'page.create:after' => function ($page) {
            if (Stream::isPost($page) === true
                || $page->intendedTemplate()->name() === 'project'
            ) {
                \Risto\Stream\FeedIndex::rebuild();
            }
        },
        'page.update:before' => function ($page) {
            if (Stream::isPost($page) === true
                || $page->intendedTemplate()->name() === 'project'
            ) {
                \Risto\Stream\FeedIndex::markDirty();
            }
        },
        /**
         * The date can be edited in the Panel after a post is created, which
         * would leave the folder number pointing at the old moment and the
         * post stranded in the wrong place in the feed.
         *
         * syncSortkey() returns false when nothing changed, which is what
         * stops this hook from recursing through its own update().
         */
        'page.update:after' => function ($newPage) {
            if (Stream::isPost($newPage) === false
                && $newPage->intendedTemplate()->name() !== 'project'
            ) {
                return;
            }

            if (Stream::isPost($newPage) === true) {
                Stream::syncSortkey($newPage);
            }

            if ($newPage->intendedTemplate()->name() === 'project') {
                \Risto\Stream\Projects::syncSortkey($newPage);
            }

            \Risto\Stream\FeedIndex::rebuild();
        },
        'page.delete:after' => function ($status, $page) {
            if (Stream::isPost($page) === true
                || $page->intendedTemplate()->name() === 'project'
            ) {
                \Risto\Stream\FeedIndex::rebuild();
            }
        },
        'page.changeStatus:before' => function ($page) {
            if (Stream::isPost($page) === true
                || $page->intendedTemplate()->name() === 'project'
            ) {
                \Risto\Stream\FeedIndex::markDirty();
            }
        },
        'page.changeStatus:after' => function ($newPage) {
            if (Stream::isPost($newPage) === true
                || $newPage->intendedTemplate()->name() === 'project'
            ) {
                \Risto\Stream\FeedIndex::rebuild();
            }
        },
        'page.move:before' => function ($page) {
            if ($page->intendedTemplate()->name() === 'project') {
                \Risto\Stream\FeedIndex::markDirty();
            }
        },
        'page.move:after' => function ($newPage) {
            if ($newPage->intendedTemplate()->name() === 'project') {
                \Risto\Stream\FeedIndex::rebuild();
            }
        },
        'page.changeSlug:before' => function ($page, $slug) {
            if ($page->intendedTemplate()->name() !== 'project') {
                return;
            }

            foreach (\Risto\Stream\Projects::buckets() as $bucket) {
                foreach ($bucket->childrenAndDrafts() as $project) {
                    if ($project->is($page) === false && $project->slug() === $slug) {
                        throw new \Kirby\Exception\DuplicateException(
                            message: 'That project slug is already in use.'
                        );
                    }
                }
            }
        },
    ],

    /**
     * A field whose options depend on another field's value.
     *
     * Blueprints under site/blueprints are YAML only, but a plugin may
     * register one as a callable that returns the array — which is what lets
     * the per-tile column choice follow the grid's own column count instead
     * of being a second, hand-maintained list that silently drifts out of
     * step with it.
     *
     * The value read here is the saved one. Changing the column count and
     * then opening the picker in the same unsaved session still shows the
     * previous range until the page is saved and reloaded.
     */
    'blueprints' => [
        'fields/tile-span' => function (Kirby $kirby): array {
            $home = $kirby->site()->homePage();
            $max  = (int) ($home?->gridColumns()->or(4)->value() ?? 4);
            $max  = max(1, min(12, $max));

            $options = [];

            for ($columns = 1; $columns <= $max; $columns++) {
                $options[$columns] = (string) $columns;
            }

            return [
                'type'    => 'select',
                'label'   => 'Columns',
                'options' => $options,
                'help'    => 'Leave empty to use the item\'s own tile size. '
                           . 'The range follows the grid\'s column count.',
            ];
        },
    ],

    'siteMethods' => [
        /**
         * One page of the feed, newest first.
         *
         * @return array{posts: \Kirby\Cms\Pages, nextCursor: string|null}
         */
        'feed' => function (string|null $cursor = null): array {
            return Feed::instance()->posts($cursor);
        },

        /**
         * Every category already in use, for the tags field's autocomplete.
         *
         * Walked bucket by bucket for the same reason as the picker: reading
         * site.index would open every content file in the installation.
         */
        'projectCategories' => function (): array {
            $seen = [];

            foreach (\Risto\Stream\Curated::selectable() as $page) {
                foreach ($page->categories()->split(',') as $category) {
                    $seen[$category] = $category;
                }
            }

            ksort($seen, SORT_NATURAL | SORT_FLAG_CASE);

            return array_values($seen);
        },

        /**
         * Everything the curated grid's page picker may offer.
         */
        'curatable' => function (): \Kirby\Cms\Pages {
            return \Risto\Stream\Curated::selectable();
        },
    ],

]);
