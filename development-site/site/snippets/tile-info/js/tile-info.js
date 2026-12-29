////// Lib. //////
//////////////////

import Component from 'gia/Component';

// Comp. class ///
//////////////////

/**
 * Shows a tile's details over the tile itself.
 *
 * Only one panel is open at a time — the grid is dense, and two open panels
 * read as a glitch rather than a comparison.
 */
export default class TileInfo extends Component {
  constructor(element) {
    super(element);

    /////// Options ////////
    ////////////////////////

    // Setter: merges g-options over these. See CLAUDE.md.
    this.options = {
      name: 'TileInfo',
      logs: false,
    };

    /////// State //////////
    ////////////////////////

    this.open = null;

    this.onClick = this.handleClick.bind(this);
    this.onKeydown = this.handleKeydown.bind(this);
  }

  ////////////// Mount ///////////////
  ////////////////////////////////////

  mount() {
    document.addEventListener('click', this.onClick);
    document.addEventListener('keydown', this.onKeydown);
  }

  ///////////// Unmount //////////////
  ////////////////////////////////////

  unmount() {
    document.removeEventListener('click', this.onClick);
    document.removeEventListener('keydown', this.onKeydown);
    this.open = null;
  }

  ////////////// Events //////////////
  ////////////////////////////////////

  handleClick(event) {
    const button = event.target.closest('[data-info]');

    // A click anywhere else closes what is open, including on the panel —
    // the panel covers the tile, so there is nothing else to dismiss it with.
    if (!button) {
      this.close();
      return;
    }

    event.preventDefault();

    const panel = document.getElementById(`info-${button.dataset.info}`);

    if (!panel) return;

    if (this.open === panel) {
      this.close();
      return;
    }

    this.close();
    this.show(button, panel);
  }

  handleKeydown(event) {
    if (event.key === 'Escape') this.close();
  }

  ////////////// Helpers /////////////
  ////////////////////////////////////

  show(button, panel) {
    panel.classList.add('is-open');
    button.setAttribute('aria-expanded', 'true');
    button.classList.add('is-on');

    this.open = panel;
    this.trigger = button;
  }

  close() {
    if (!this.open) return;

    this.open.classList.remove('is-open');
    this.trigger?.setAttribute('aria-expanded', 'false');
    this.trigger?.classList.remove('is-on');

    this.open = null;
    this.trigger = null;
  }
}
