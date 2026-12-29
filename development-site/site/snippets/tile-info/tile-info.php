<?php

/**
 * Toggling of the per-tile details panels.
 *
 * Chrome-level and delegated, for the same reason as Favourites: a component
 * placed inside a tile would have its refs adopted by StreamFeed, which wraps
 * the grid. See CLAUDE.md.
 */

?>

<div g-component="TileInfo" class="tile-info-controller" hidden></div>
