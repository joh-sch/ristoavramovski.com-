////// Lib. //////
//////////////////

import Component from 'gia/Component';

// Comp. class ///
//////////////////

/**
 * Drives the slideshow arrows.
 *
 * The strip is an ordinary scroll container, so this only does what a
 * trackpad already could — which is why the arrows can be absent, disabled or
 * broken without the strip becoming unusable.
 */
export default class Slideshow extends Component {
  constructor(element) {
    super(element);

    /////// Options ////////
    ////////////////////////

    // Setter: merges g-options over these. See CLAUDE.md.
    this.options = {
      name: 'Slideshow',
      logs: false,
    };

    /////// State //////////
    ////////////////////////

    this.onClick = this.handleClick.bind(this);
    this.onScroll = this.handleScroll.bind(this);
    this.onTilesAdded = this.refresh.bind(this);
  }

  ////////////// Mount ///////////////
  ////////////////////////////////////

  mount() {
    document.addEventListener('click', this.onClick);
    document.addEventListener('risto:tiles-added', this.onTilesAdded);

    // Capturing, because scroll does not bubble.
    document.addEventListener('scroll', this.onScroll, true);

    this.refresh();
  }

  ///////////// Unmount //////////////
  ////////////////////////////////////

  unmount() {
    document.removeEventListener('click', this.onClick);
    document.removeEventListener('risto:tiles-added', this.onTilesAdded);
    document.removeEventListener('scroll', this.onScroll, true);
  }

  ////////////// Events //////////////
  ////////////////////////////////////

  handleClick(event) {
    const button = event.target.closest('[data-slide]');

    if (!button) return;

    event.preventDefault();

    const track = button.closest('.slideshow')?.querySelector('.slideshow__track');

    if (!track) return;

    // A screenful at a time rather than one slide: slides vary in width here,
    // so "one slide" is not a constant and paging by the visible area is both
    // predictable and what the scrollbar would do.
    const step = track.clientWidth * 0.8;

    track.scrollBy({
      left: button.dataset.slide === 'prev' ? -step : step,
      behavior: 'smooth',
    });
  }

  handleScroll(event) {
    if (event.target?.classList?.contains('slideshow__track') === true) {
      this.mark(event.target);
    }
  }

  ////////////// Helpers /////////////
  ////////////////////////////////////

  refresh() {
    document.querySelectorAll('.slideshow__track').forEach((track) => this.mark(track));
  }

  /**
   * Dims the arrow that has nowhere left to go.
   */
  mark(track) {
    const slideshow = track.closest('.slideshow');

    if (!slideshow) return;

    // A pixel of slack: scrollWidth and clientWidth can disagree by a
    // fraction at the end of a smooth scroll, which would leave an arrow lit
    // with nothing to scroll to.
    const atStart = track.scrollLeft <= 1;
    const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;

    slideshow.classList.toggle('is-at-start', atStart);
    slideshow.classList.toggle('is-at-end', atEnd);
  }
}
