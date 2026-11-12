// Listen for incoming messages from popup.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  
  if (message.action === "FILL_FORM_BEGIN") {
    const values = message.payload;
    
    $("#UserName").val(values.username);
    $("#Password").val(values.password);

    sendResponse({ status: "Success!" });
  } else if (message.action === "FILL_STORED_DATA_BEGIN") {
    const values = message.payload?.values;

    if (!values || !Array.isArray(values)) {
      sendResponse({ status: "No stored data found." });
      return;
    }

    const errors = [];
    const checkboxErrors = [];
    const radioErrors = [];
    const clickErrors = [];
    values.forEach((item) => {
      const { selector, value } = item;
      if (item.type === "click") {
        const error = clickElements(selector);
        if (error) {
          clickErrors.push(error);
        }
      } else if (item.type === "select") {
        const error = setSelectValue(selector, item.valueType, value);
        if (error) {
          errors.push(error);
        }
      } else if (item.type === "toggle") {
        const error = setCheckboxValue(selector, value);
        if (error) {
          checkboxErrors.push(error);
        }
      } else if (item.type === "radio") {
        const error = setRadioValue(selector, item.valueType, value);
        if (error) {
          radioErrors.push(error);
        }
      } else {
        $(selector).val(value);
      }
    });

    const allErrors = [...errors, ...checkboxErrors, ...radioErrors, ...clickErrors];
    const errorType = [errors, checkboxErrors, radioErrors, clickErrors].filter(group => group.length).length > 1
      ? "field values"
      : errors.length
        ? "select value"
        : checkboxErrors.length
          ? "checkbox state"
          : radioErrors.length
            ? "radio value"
            : "click action";
    sendResponse({
      status: allErrors.length ? `Unable to set ${errorType}: ${allErrors.join("; ")}` : "Success!"
    });
  }
  
  return true; // Keeps the messaging channel open for asynchronous responses
});

function setSelectValue(selector, valueType, value) {
  if (!["value", "text", "number"].includes(valueType)) {
    return `invalid option match type "${valueType}"`;
  }

  const targets = $(selector);
  if (targets.length === 0) {
    return `no element matched "${selector}"`;
  }

  let error = null;
  targets.each(function() {
    if (this.tagName !== "SELECT") {
      error = `element matched by "${selector}" is not a select`;
      return;
    }

    const options = Array.from(this.options);
    let optionIndex = -1;

    if (valueType === "number") {
      const numberText = String(value ?? "").trim();
      const optionNumber = Number(numberText);
      if (!/^[1-9]\d*$/.test(numberText) || !Number.isSafeInteger(optionNumber) || optionNumber > options.length) {
        error = `option number "${numberText}" is outside 1-${options.length}`;
        return;
      }
      optionIndex = optionNumber - 1;
    } else if (valueType === "text") {
      optionIndex = options.findIndex(option => option.text === String(value ?? ""));
    } else {
      optionIndex = options.findIndex(option => option.value === String(value ?? ""));
    }

    if (optionIndex === -1) {
      error = `no option matched ${valueType === "text" ? "text" : "value"} "${value}"`;
      return;
    }

    this.selectedIndex = optionIndex;
    dispatchFormChangeEvents(this);
  });

  return error;
}

function clickElements(selector) {
  if (typeof selector !== "string" || !selector.trim()) {
    return "target selector is empty";
  }

  let targets;
  try {
    targets = $(selector);
  } catch {
    return `invalid target selector "${selector}"`;
  }

  if (targets.length === 0) {
    return `no element matched "${selector}"`;
  }

  let error = null;
  targets.each(function() {
    if (typeof this.click !== "function") {
      error = `element matched by "${selector}" cannot be clicked`;
      return;
    }
    this.click();
  });

  return error;
}

function setCheckboxValue(selector, value) {
  if (typeof value !== "boolean") {
    return `invalid checkbox state "${value}"`;
  }

  const targets = $(selector);
  if (targets.length === 0) {
    return `no element matched "${selector}"`;
  }

  let error = null;
  targets.each(function() {
    if (!(this instanceof HTMLInputElement) || this.type !== "checkbox") {
      error = `element matched by "${selector}" is not a checkbox`;
      return;
    }

    this.checked = value;
    dispatchFormChangeEvents(this);
  });

  return error;
}

function setRadioValue(selector, valueType, value) {
  const matchType = valueType || "value";
  if (!["value", "text", "number"].includes(matchType)) {
    return `invalid radio match type "${matchType}"`;
  }

  const targets = $(selector);
  if (targets.length === 0) {
    return `no element matched "${selector}"`;
  }

  let error = null;
  targets.each(function() {
    if (!(this instanceof HTMLInputElement) || this.type !== "radio") {
      error = `element matched by "${selector}" is not a radio input`;
    }
  });
  if (error) {
    return error;
  }

  const matches = [];
  const radios = [];
  targets.each(function() { radios.push(this); });
  if (matchType === "number") {
    const numberText = String(value ?? "").trim();
    const radioNumber = Number(numberText);
    if (!/^[1-9]\d*$/.test(numberText) || !Number.isSafeInteger(radioNumber) || radioNumber > radios.length) {
      return `radio number "${numberText}" is outside 1-${radios.length}`;
    }
    matches.push(radios[radioNumber - 1]);
  } else if (matchType === "text") {
    const expectedText = normalizeRadioText(value);
    radios.forEach(radio => {
      const labels = radio.labels ? Array.from(radio.labels) : [];
      if (labels.some(label => isVisibleRadioLabel(label) && normalizeRadioText(label.innerText ?? label.textContent) === expectedText)) {
        matches.push(radio);
      }
    });
  } else {
    const expectedValue = String(value ?? "");
    radios.forEach(radio => {
      if (radio.value === expectedValue) {
        matches.push(radio);
      }
    });
  }

  if (matches.length === 0) {
    return `no radio matched ${matchType === "text" ? "text" : "value"} "${value}"`;
  }

  matches.forEach(radio => {
    radio.checked = true;
    dispatchFormChangeEvents(radio);
  });

  return null;
}

function normalizeRadioText(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function isVisibleRadioLabel(label) {
  if (typeof label.getClientRects === "function" && label.getClientRects().length === 0) {
    return false;
  }
  if (typeof getComputedStyle === "function") {
    const style = getComputedStyle(label);
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") {
      return false;
    }
  }
  return true;
}

function dispatchFormChangeEvents(element) {
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}
