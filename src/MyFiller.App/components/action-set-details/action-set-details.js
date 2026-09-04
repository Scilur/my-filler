class ActionSetDetails extends HTMLElement {
  constructor() {
    super();
    this.controlName = 'urlPathControl';
  }

  static get observedAttributes() {
    return [];
  }

  connectedCallback() {
    this.controlName = this.getAttribute('name') || 'urlPathControl';
    this.render();
  }

  attributeChangedCallback() {
    this.render();
  }

  
  render() {
    const controlName = this.controlName;

    this.innerHTML = `
      <div>
        <div class="url-input-row">
          <label class="info">URL:</label>
          <input type="text" id="txt_${controlName}" name="txt_${controlName}" class="form-control form-control-sm get-url-button" autocomplete="off" placeholder="URL" />
          <button id="btn_${controlName}_GetCurrentUrl" name="btn_${controlName}_GetCurrentUrl" class="btn btn-sm btn-info btn-get-url" title="Get URL"><i class="bi bi-arrow-left-circle btn-get-url"></i></button>
        </div>
        <div class="url-input-row top-spacer">
          <div class="btn-group btn-group-sm" role="group" aria-label="Basic radio toggle button group">
            <input type="radio" class="btn-check btn-sm" name="urlPartType_${controlName}" id="urlPartType1_${controlName}" autocomplete="off" value="full-url" checked />
            <label class="btn btn-outline-primary" for="urlPartType1_${controlName}">Full URL</label>

            <input type="radio" class="btn-check btn-sm" name="urlPartType_${controlName}" id="urlPartType3_${controlName}" autocomplete="off" value="url-only" />
            <label class="btn btn-outline-primary" for="urlPartType3_${controlName}">Only URL</label>

            <input type="radio" class="btn-check btn-sm" name="urlPartType_${controlName}" id="urlPartType4_${controlName}" autocomplete="off" value="domain-only" />
            <label class="btn btn-outline-primary" for="urlPartType4_${controlName}">Only Domain</label>
          </div>
          <label class="info" id="lblPathSelector_${controlName}"></label>
        </div>
      </div>
    `;

    this.querySelector(`#btn_${controlName}_GetCurrentUrl`).addEventListener("click", async function(e) {
        e.preventDefault();
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        const [tab] = tabs || [];
        if (!!tab?.url) {
          this.querySelector(`#txt_${controlName}`).value = tab.url || "";
        }
        this.updatePathSelectorLabel();
    }.bind(this));

    this.querySelectorAll(`input[name='urlPartType_${controlName}']`).forEach((radio) => {
      radio.addEventListener("change", function() {
        this.updatePathSelectorLabel();
      }.bind(this));
    });
  }

  updatePathSelectorLabel() {
    const controlName = this.controlName;
    const selectedValue = $(`input[name="urlPartType_${controlName}"]:checked`).val() || "full-url";
    var currentUrl = $(`#txt_${controlName}`).val() || "";
    
    if (!currentUrl) {
        $(`#lblPathSelector_${controlName}`).text("");
    } else {
        var pathSelector = DRE.UrlUtils.buildPathSelector(currentUrl, selectedValue);
        $(`#lblPathSelector_${controlName}`).text(pathSelector);
    }
  }

  setVal(url, urlPartType) {
    const controlName = this.controlName;
    $(`#txt_${controlName}`).val(url || "");    
    const selectedurlPartType = urlPartType || "full-url";
    const radioToCheck = $(`input[name='urlPartType_${controlName}'][value='${selectedurlPartType}']`);
    if (radioToCheck.length > 0) {
      radioToCheck.prop("checked", true);
      this.updatePathSelectorLabel();
    }
  }

  getVal() {
    const controlName = this.controlName;
    return {
      url: $(`#txt_${controlName}`).val() || "",
      urlPartType: $(`input[name="urlPartType_${controlName}"]:checked`).val() || "full-url"
    };
  }
}


customElements.define('action-set-details', ActionSetDetails);
