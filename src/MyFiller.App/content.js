// Listen for incoming messages from popup.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  
  if (message.action === "GET_SELECTOR_OPTIONS") {
    sendResponse({ options: getSelectorOptions(message.inputType) });
  } else if (message.action === "GET_FIELD_VALUE_OPTIONS") {
    sendResponse({ options: getFieldValueOptions(message.selector, message.inputType) });
  } else if (message.action === "FILL_FORM_BEGIN") {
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

    const result = executeStoredValues(values);
    if (result && typeof result.then === "function") {
      result.then(sendResponse).catch(error => {
        sendResponse({ status: `Unable to fill stored data: ${error.message}` });
      });
    } else {
      sendResponse(result);
    }
  }
  
  return true; // Keeps the messaging channel open for asynchronous responses
});

function getSelectorOptions(inputType) {
  if (inputType === "radio") {
    const names = new Set();
    document.querySelectorAll('input[type="radio"]').forEach(element => {
      if (element.name) {
        names.add(element.name);
      }
    });
    return Array.from(names, name => `input[type="radio"][name=${CSS.escape(name)}]`);
  }

  const selectorsByType = {
    textbox: 'input:not([type]), input[type="text"], input[type="email"], input[type="password"], input[type="search"], input[type="tel"], input[type="url"], input[type="number"], input[type="date"], input[type="datetime-local"], input[type="month"], input[type="time"], input[type="week"], textarea',
    select: "select",
    toggle: 'input[type="checkbox"]',
    click: 'button, a[href], input[type="button"], input[type="submit"], input[type="reset"]'
  };
  const selector = selectorsByType[inputType];
  if (!selector) {
    return [];
  }

  const ids = new Set();
  document.querySelectorAll(selector).forEach(element => {
    if (element.id) {
      ids.add(element.id);
    }
  });
  return Array.from(ids);
}

const MAX_PAUSE_DURATION_MS = 2147483647;

function executeStoredValues(values, startIndex = 0, errorGroups = {
  "select value": [],
  "checkbox state": [],
  "radio value": [],
  "click action": [],
  "pause duration": [],
  "textbox value": []
}) {
  for (let index = startIndex; index < values.length; index += 1) {
    const item = values[index];
    const { selector, value } = item;
    let error = null;
    let errorType = null;

    if (item.type === "pause") {
      const duration = parsePauseDuration(item.duration);
      if (duration.error) {
        errorGroups["pause duration"].push(duration.error);
        continue;
      }

      return new Promise(resolve => setTimeout(resolve, duration.value))
        .then(() => executeStoredValues(values, index + 1, errorGroups));
    } else if (item.type === "click") {
      error = clickElements(selector);
      errorType = "click action";
    } else if (item.type === "select") {
      error = setSelectValue(selector, item.valueType, value);
      errorType = "select value";
    } else if (item.type === "toggle") {
      error = setCheckboxValue(selector, value);
      errorType = "checkbox state";
    } else if (item.type === "radio") {
      error = setRadioValue(selector, item.valueType, value);
      errorType = "radio value";
    } else if (item.valueSource) {
      return resolveTextboxValue(item.valueSource).then(result => {
        if (result.error) {
          errorGroups["textbox value"].push(`"${selector}": ${result.error}`);
        } else {
          try {
            const targets = $(selector);
            if (!targets.length) throw new Error("no matching element");
            setTextboxValue(targets, result.value);
          } catch (error) {
            errorGroups["textbox value"].push(`"${selector}": ${error.message}`);
          }
        }
        return executeStoredValues(values, index + 1, errorGroups);
      });
    } else {
      setTextboxValue($(selector), value);
    }

    async function resolveTextboxValue(source) {
      try {
        if (source.type === "random-list") {
          if (!source.listId) throw new Error("values list is not selected");
          const result = await chrome.storage.local.get(["VALUES-LISTS"]);
          const lists = result["VALUES-LISTS"];
          const list = Array.isArray(lists) ? lists.find(item => item.id === source.listId) : null;
          if (!list) throw new Error(`values list "${source.listId}" not found`);
          if (!Array.isArray(list.values) || list.values.length === 0) {
            throw new Error(`values list "${source.listId}" is empty`);
          }
          const item = list.values[Math.floor(Math.random() * list.values.length)];
          const value = typeof item === "object" && item !== null ? item.value : item;
          if (typeof value !== "string") throw new Error(`values list "${source.listId}" contains an invalid value`);
          return { value };
        }
        return { value: DRE.TextboxValueSource.randomRangeValue(source) };
      } catch (error) {
        return { error: error.message };
      }
    }

    if (error) {
      errorGroups[errorType].push(error);
    }
  }

  const groupsWithErrors = Object.entries(errorGroups).filter(([, errors]) => errors.length);
  if (groupsWithErrors.length === 0) {
    return { status: "Success!" };
  }

  const allErrors = groupsWithErrors.flatMap(([, errors]) => errors);
  const errorType = groupsWithErrors.length > 1 ? "field values" : groupsWithErrors[0][0];
  return { status: `Unable to set ${errorType}: ${allErrors.join("; ")}` };
}

function focusActionTarget(element) {
  if (typeof element.focus === "function") {
    element.focus();
  }
}

function setTextboxValue(targets, value) {
  targets.val(function() {
    focusActionTarget(this);
    return value;
  });
}

function parsePauseDuration(value) {
  const durationText = String(value ?? "").trim();
  const duration = Number(durationText);
  if (!/^\d+$/.test(durationText) || !Number.isSafeInteger(duration) || duration > MAX_PAUSE_DURATION_MS) {
    return { error: `invalid duration "${durationText}" (expected 0-${MAX_PAUSE_DURATION_MS} ms)` };
  }

  return { value: duration };
}

function setSelectValue(selector, valueType, value) {
  if (!["value", "text", "number", "random"].includes(valueType)) {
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

    if (valueType === "random") {
      const availableOptions = options.filter(option => !isFormControlDisabled(option));
      if (isFormControlDisabled(this) || availableOptions.length === 0) {
        error = `no enabled options in select "${selector}"`;
        return;
      }
      optionIndex = options.indexOf(availableOptions[Math.floor(Math.random() * availableOptions.length)]);
    } else if (valueType === "number") {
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

    focusActionTarget(this);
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
    focusActionTarget(this);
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

    focusActionTarget(this);
    this.checked = value;
    dispatchFormChangeEvents(this);
  });

  return error;
}

function setRadioValue(selector, valueType, value) {
  const matchType = valueType || "value";
  if (!["value", "text", "number", "random"].includes(matchType)) {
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
  if (matchType === "random") {
    const group = getRadioGroup(selector, radios);
    if (group.error) {
      return group.error;
    }
    const availableRadios = group.radios.filter(radio => !isFormControlDisabled(radio));
    if (availableRadios.length === 0) {
      return `no enabled radios in group "${selector}"`;
    }
    matches.push(availableRadios[Math.floor(Math.random() * availableRadios.length)]);
  } else if (matchType === "number") {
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
    focusActionTarget(radio);
    radio.checked = true;
    dispatchFormChangeEvents(radio);
  });

  return null;
}

function getRadioGroup(selector, matchedRadios) {
  const first = matchedRadios[0];
  if (!first.name) {
    return { error: `selector "${selector}" does not identify a named radio group` };
  }

  const root = typeof first.getRootNode === "function" ? first.getRootNode() : document;
  if (matchedRadios.some(radio =>
    radio.name !== first.name ||
    radio.form !== first.form ||
    (typeof radio.getRootNode === "function" ? radio.getRootNode() : document) !== root
  )) {
    return { error: `selector "${selector}" matched radios from multiple groups` };
  }

  const rootRadios = root && typeof root.querySelectorAll === "function"
    ? Array.from(root.querySelectorAll('input[type="radio"]'))
    : matchedRadios;
  const radios = rootRadios.filter(radio =>
    radio instanceof HTMLInputElement &&
    radio.type === "radio" &&
    radio.name === first.name &&
    radio.form === first.form &&
    (typeof radio.getRootNode === "function" ? radio.getRootNode() : document) === root
  );
  return { radios: radios.length ? radios : matchedRadios };
}

function isFormControlDisabled(element) {
  if (typeof element.matches === "function") {
    return element.matches(":disabled");
  }
  if (element.disabled) {
    return true;
  }
  return element.tagName === "OPTION" &&
    element.parentElement?.tagName === "OPTGROUP" &&
    element.parentElement.disabled === true;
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
