class ToggleButton extends HTMLElement {
  constructor() {
    super();

    this.activeState = 0;
    this.handlers = new Map();
  }

  static get observedAttributes() {
    return ['init-title', 'alt-title'];
  }

  connectedCallback() {
    this.render();
  }

  attributeChangedCallback() {
    this.render();
  }

  onClick(stateName, callback) {
    if (typeof callback === 'function') {
        this.handlers.set(stateName, callback);
    } else {
        console.error(`Переданный обработчик для "${stateName}" не является функцией.`);
    }
  }

  

  render() {
    const initTitle = this.getAttribute('init-title') || 'Action One';
    const altTitle = this.getAttribute('alt-title') || 'Action Two';

    const initStateCode = this.getAttribute('init-state-code') || 'state1';
    const altStateCode = this.getAttribute('alt-state-code') || 'state2';

    const currentTitle = this.activeState === 0 ? initTitle : altTitle;

    this.innerHTML = `
        <a href="#" id="btnSetValues" class="toggle-link-element href-button">
            ${currentTitle}
        </a>
    `;

    this.querySelector('.toggle-link-element').addEventListener('click', (event) => {
      event.preventDefault();

      const currentStateKey = this.activeState === 0 ? initStateCode : altStateCode;
      const currentHandler = this.handlers.get(currentStateKey);

      if (currentHandler) {
        currentHandler();
      }

      this.activeState = this.activeState === 0 ? 1 : 0;

      this.render();
    });
  }
}


customElements.define('toggle-button', ToggleButton);
