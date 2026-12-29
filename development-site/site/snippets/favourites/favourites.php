<?php

/**
 * Favouriting, handled for the whole page from one place.
 *
 * There is deliberately no component on the tiles themselves. gia resolves
 * refs by querying every [g-ref] descendant of a component's element and does
 * not stop at nested components, so a component inside a tile would be
 * adopted by StreamFeed, which wraps the grid. This one lives in the chrome
 * and finds its buttons by delegation instead — see CLAUDE.md.
 *
 * Favourites are per-visitor and live in localStorage. They are a viewing
 * preference rather than site content, exactly like the colour controls, so
 * there is no account, no server round-trip and nothing shared between people.
 */

?>

<div
  g-component="Favourites"
  g-options  ='<?= json_encode((object) [
      'storageKey' => 'risto.favourites',
  ]) ?>'
  class      ="favourites"
  hidden></div>
