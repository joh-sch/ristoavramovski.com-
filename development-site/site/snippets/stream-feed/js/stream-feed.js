////// Lib. //////
//////////////////

import Component from 'gia/Component';
import { refreshLazyLoad } from '../../../../app/modules/LazyLoad.js';

///// Assets /////
//////////////////

// Narrowest a tile may get before the screen is considered too small for
// another column. This governs the count alone — the gap is deliberately not
// part of it, so spacing changes how wide tiles are without changing how many
// there are.
const MIN_TILE = 220;

// Absolute floor. Only reached when the gap is large enough that the tiles
// would otherwise be squeezed to nothing.
const MIN_VISIBLE = 40;

const DEFAULT_COLUMNS = 4;
const DEFAULT_GAP = 16;

/**
 * How many columns to use, never more than the configured count.
 *
 * The count is a target, not a ceiling to negotiate: a gap must not quietly
 * reduce it, because a curated row whose spans add up to the count would then
 * wrap. Only two things lower it — a screen too narrow to host that many
 * tiles, and a gap so wide the tiles would disappear entirely.
 */
function columnsFor(width, max, gap) {
  let columns = Math.max(1, Math.min(max, Math.floor(width / MIN_TILE)));

  while (columns > 1 && (width - gap * (columns - 1)) / columns < MIN_VISIBLE) {
    columns--;
  }

  return columns;
}

// Comp. class ///
//////////////////

/**
 * Column masonry plus cursor-driven infinite scroll.
 *
 * ── Why this is not CSS ─────────────────────────────────────────────────
 * `columns` fills column 1 before column 2, so an endless feed would run the
 * first column infinitely long and read vertically instead of chronologically.
 * Grid row-spans need `dense` to avoid gaps, and `dense` backfills a NEW post
 * into an OLD gap higher up the page — putting new work above old. Neither
 * gives shortest-column packing with chronological order.
 *
 * ── Why this is not slow ────────────────────────────────────────────────
 * Masonry is usually slow because it waits for images to load before it can
 * measure them. Here the server already knows every image's dimensions, and
 * lazy-img puts them on the <img> as an aspect-ratio — so the browser
 * reserves the right space immediately and a measurement taken before any
 * image has loaded is already correct.
 *
 * Measuring is batched: all widths are written, then all heights read, then
 * all positions written. One reflow per batch rather than one per tile.
 *
 * Column heights are carried forward, so appending a page positions only the
 * new tiles — existing ones are never touched.
 */
export default class StreamFeed extends Component {
  /////////// Constructor ////////////
  ////////////////////////////////////

  constructor(el) {
    super(el);

    //// DOM references ////
    ////////////////////////

    this.ref = {
      grid: null,
      sentinel: null,
      more: null,
      status: null,
    };

    /////// Options ////////
    ////////////////////////

    // Setter: merges g-options over these. See CLAUDE.md.
    this.options = {
      name: 'StreamFeed',
      feedUrl: '',
      cursor: null,
      columns: DEFAULT_COLUMNS,
      gap: DEFAULT_GAP,
      logs: false,
    };

    /////// State //////////
    ////////////////////////

    this.columns = 0;
    this.maxColumns = DEFAULT_COLUMNS;
    this.gap = DEFAULT_GAP;
    this.columnHeights = [];
    this.columnWidth = 0;
    this.loading = false;
    this.exhausted = false;
    this.observer = null;
    this.resizeObserver = null;

    this.onResize = this.handleResize.bind(this);
  }

  ////////////// Mount ///////////////
  ////////////////////////////////////

  mount() {
    if (!this.ref.grid) return;

    this.element.classList.add('is-masonry');

    const max = parseInt(this.options.columns, 10);
    this.maxColumns = max > 0 ? max : DEFAULT_COLUMNS;

    // A gap of 0 is a legitimate choice — a flush grid — so this checks for a
    // usable number rather than for truthiness.
    const gap = parseInt(this.options.gap, 10);
    this.gap = Number.isFinite(gap) && gap >= 0 ? gap : DEFAULT_GAP;

    this.layoutAll();

    // Observing the grid rather than the window catches sidebars and zoom,
    // not just viewport changes.
    if ('ResizeObserver' in window) {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.ref.grid);
    } else {
      window.addEventListener('resize', this.onResize);
    }

    this.observeSentinel();
  }

  ///////////// Unmount //////////////
  ////////////////////////////////////

  unmount() {
    this.resizeObserver?.disconnect();
    this.observer?.disconnect();
    window.removeEventListener('resize', this.onResize);
  }

  ////////////// Layout //////////////
  ////////////////////////////////////

  /**
   * Re-lays out every tile. Only on first mount and on a column-count change.
   */
  layoutAll() {
    const width = this.ref.grid.clientWidth;
    if (width === 0) return;

    this.columns = columnsFor(width, this.maxColumns, this.gap);
    // Floored, not fractional. A fractional column width puts every column
    // after the first on a half-pixel, and everything inside it then renders
    // off the pixel grid — which reads as softened, very slightly misaligned
    // edges on the stacked project layers. The grid gives up at most
    // (columns - 1) pixels of width on the right to keep every tile sharp.
    this.columnWidth = Math.floor((width - this.gap * (this.columns - 1)) / this.columns);
    // Published so a tile can size itself from one column rather than from
    // its own width — the slideshow strip's fixed height is a multiple of it.
    // Written before place() measures anything, or the measurement would use
    // the previous value.
    this.ref.grid.style.setProperty('--column-width', `${this.columnWidth}px`);

    this.columnHeights = new Array(this.columns).fill(0);

    this.place(Array.from(this.ref.grid.children));
  }

  /**
   * Positions the given tiles, continuing from the current column heights.
   */
  place(tiles) {
    // Pass 1 — write every width. Span is known from the markup, so no
    // measurement is needed to decide it.
    const items = tiles.map((tile) => {
      const span = Math.min(parseInt(tile.dataset.span || '1', 10) || 1, this.columns);
      const width = this.columnWidth * span + this.gap * (span - 1);

      tile.style.width = `${width}px`;

      // A tile being re-laid out still carries content-visibility from its
      // last placement, which would make an off-screen tile report its
      // contain-intrinsic-size instead of its real height.
      tile.classList.remove('is-placed');

      return { tile, span, width };
    });

    // Pass 2 — read every height. One reflow for the whole batch.
    for (const item of items) {
      item.height = item.tile.offsetHeight;
    }

    // Pass 3 — pack and write positions. Height does not depend on placement,
    // so this needs no further reads.
    for (const { tile, span, width, height } of items) {
      const column = this.shortestColumn(span);
      const top = Math.max(...this.columnHeights.slice(column, column + span));

      tile.style.transform = `translate3d(${column * (this.columnWidth + this.gap)}px, ${top}px, 0)`;

      for (let i = column; i < column + span; i++) {
        this.columnHeights[i] = top + height + this.gap;
      }

      tile.style.containIntrinsicSize = `${Math.round(width)}px ${Math.round(height)}px`;
      tile.classList.add('is-placed');
    }

    this.ref.grid.style.height = `${Math.max(...this.columnHeights, 0)}px`;
  }

  /**
   * Index of the span-wide slot whose tallest column is lowest.
   */
  shortestColumn(span) {
    let best = 0;
    let bestHeight = Infinity;

    for (let i = 0; i <= this.columns - span; i++) {
      const height = Math.max(...this.columnHeights.slice(i, i + span));

      // Strictly less-than keeps ties going to the leftmost column, which
      // preserves left-to-right reading order among equal candidates.
      if (height < bestHeight) {
        bestHeight = height;
        best = i;
      }
    }

    return best;
  }

  handleResize() {
    const width = this.ref.grid.clientWidth;
    if (width === 0) return;

    const columns = columnsFor(width, this.maxColumns, this.gap);

    // Width changes within a breakpoint still need the tiles re-measured,
    // but this is the cheap common case: nothing to do if nothing moved.
    if (columns === this.columns && Math.abs(width - this.lastWidth) < 1) return;

    this.lastWidth = width;
    this.layoutAll();
  }

  ////////// Infinite scroll /////////
  ////////////////////////////////////

  observeSentinel() {
    if (!this.ref.sentinel || !this.options.cursor) return;

    if (!('IntersectionObserver' in window)) return; // the link stays as the fallback

    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) this.loadMore();
      },
      // Start fetching before the sentinel is actually visible.
      { rootMargin: '800px 0px' },
    );

    this.observer.observe(this.ref.sentinel);

    // The link is redundant once the observer is live.
    if (this.ref.more) this.ref.more.hidden = true;
  }

  async loadMore() {
    if (this.loading || this.exhausted || !this.options.cursor) return;

    this.loading = true;
    this.setStatus('Loading older posts…');

    try {
      const url = `${this.options.feedUrl}?cursor=${encodeURIComponent(this.options.cursor)}`;
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      });

      if (!response.ok) throw new Error('bad response');

      const result = await response.json();

      this.append(result.html);
      this.options.cursor = result.nextCursor;

      if (!result.nextCursor) {
        this.exhausted = true;
        this.observer?.disconnect();
        if (this.ref.more) this.ref.more.hidden = true;
        this.setStatus(null);
      } else {
        this.setStatus(null);
      }
    } catch {
      // Put the link back so the feed stays navigable without the observer.
      this.exhausted = true;
      this.observer?.disconnect();
      if (this.ref.more) this.ref.more.hidden = false;
      this.setStatus('Could not load older posts.');
    } finally {
      this.loading = false;
    }
  }

  /**
   * Appends a batch and positions only the new tiles.
   */
  append(html) {
    if (!html) return;

    const fragment = document.createRange().createContextualFragment(html);
    const tiles = Array.from(fragment.children);

    this.ref.grid.appendChild(fragment);

    // Existing tiles keep their positions: packing continues from the stored
    // column heights rather than starting over.
    this.place(tiles);

    document.dispatchEvent(new CustomEvent('risto:tiles-added'));

    refreshLazyLoad();
  }

  ////////////// Helpers /////////////
  ////////////////////////////////////

  setStatus(message) {
    if (!this.ref.status) return;

    this.ref.status.textContent = message || '';
    this.ref.status.hidden = !message;
  }
}
