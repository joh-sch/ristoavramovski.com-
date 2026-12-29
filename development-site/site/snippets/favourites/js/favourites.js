////// Lib. //////
//////////////////

import Component from 'gia/Component';

// Comp. class ///
//////////////////

/**
 * Per-visitor favourites, stored locally.
 *
 * Mounted once in the chrome rather than per tile: gia adopts the refs of any
 * component nested inside another, and every tile sits inside StreamFeed. So
 * this listens on the document and matches buttons by attribute.
 *
 * The stored value is a list of page ids. Ids rather than DOM positions,
 * because the feed is paginated and a tile's position is not stable.
 */
export default class Favourites extends Component {
  constructor(element) {
    super(element);

    /////// Options ////////
    ////////////////////////

    // Setter: merges g-options over these. See CLAUDE.md.
    this.options = {
      name: 'Favourites',
      storageKey: 'risto.favourites',
      logs: false,
    };

    /////// State //////////
    ////////////////////////

    this.ids = new Set();

    this.onClick = this.handleClick.bind(this);
    this.onTilesAdded = this.apply.bind(this);
  }

  ////////////// Mount ///////////////
  ////////////////////////////////////

  mount() {
    this.ids = this.read();

    document.addEventListener('click', this.onClick);

    // The feed appends tiles after the first render, and those arrive without
    // any favourite state on them.
    document.addEventListener('risto:tiles-added', this.onTilesAdded);

    this.apply();
  }

  ///////////// Unmount //////////////
  ////////////////////////////////////

  unmount() {
    document.removeEventListener('click', this.onClick);
    document.removeEventListener('risto:tiles-added', this.onTilesAdded);
  }

  ////////////// Events //////////////
  ////////////////////////////////////

  handleClick(event) {
    const button = event.target.closest('[data-favourite]');

    if (!button) return;

    event.preventDefault();

    const id = button.dataset.favourite;

    if (!id) return;

    if (this.ids.has(id)) {
      this.ids.delete(id);
    } else {
      this.ids.add(id);
      // Restarting the animation needs the class gone for a frame, so it is
      // removed on the next tick rather than on an animation event that never
      // fires when the class is simply re-added.
      button.classList.add('is-bursting');
      setTimeout(() => button.classList.remove('is-bursting'), 400);
    }

    this.write();
    this.mark(button);
  }

  ////////////// Helpers /////////////
  ////////////////////////////////////

  /**
   * Reflects stored state onto every favourite button on the page.
   */
  apply() {
    document.querySelectorAll('[data-favourite]').forEach((button) => this.mark(button));
  }

  mark(button) {
    const on = this.ids.has(button.dataset.favourite);

    button.setAttribute('aria-pressed', on ? 'true' : 'false');
    button.classList.toggle('is-on', on);
  }

  read() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.options.storageKey) || '[]');

      return new Set(Array.isArray(raw) ? raw : []);
    } catch {
      // A corrupt or unavailable store is not worth breaking the page over;
      // the visitor simply starts with nothing favourited.
      return new Set();
    }
  }

  write() {
    try {
      localStorage.setItem(this.options.storageKey, JSON.stringify([...this.ids]));
    } catch {
      // Private browsing and full quotas both land here. Favourites stay in
      // memory for this page view.
    }
  }
}
