const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appPath = path.join(__dirname, "..", "src", "MyFiller.App");
class FakeHTMLInputElement {}

function loadContentScript(targetsBySelector, executionOrder = [], invalidSelectors = [], scheduleTimeout = setTimeout, pageInputs = {}, random = Math.random) {
  let messageListener;
  const context = {
    chrome: {
      runtime: {
        onMessage: {
          addListener(listener) {
            messageListener = listener;
          }
        }
      }
    },
    document: {
      querySelectorAll(selector) {
        return pageInputs[selector] || [];
      }
    },
    CSS: {
      escape(value) {
        return String(value).replace(/[^a-zA-Z0-9_-]/g, character => `\\${character}`);
      }
    },
    Math: Object.assign(Object.create(Math), { random }),
    setTimeout: scheduleTimeout,
    HTMLInputElement: FakeHTMLInputElement,
    Event,
    getComputedStyle(label) {
      return label.style || {};
    },
    $(selector) {
      if (invalidSelectors.includes(selector)) {
        throw new Error(`invalid selector: ${selector}`);
      }
      const targets = targetsBySelector[selector] || [];
      return {
        length: targets.length,
        each(callback) {
          targets.forEach(target => callback.call(target));
        },
        val(value) {
          targets.forEach((target, index) => {
            executionOrder.push(selector);
            target.value = typeof value === "function" ? value.call(target, index, target.value) : value;
          });
        }
      };
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "utils", "field-value-options.js"), "utf8"), context);
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "content.js"), "utf8"), context);
  messageListener.getFieldValueOptionValues = context.getFieldValueOptionValues;
  return messageListener;
}

function createPopupContext() {
  const state = {
    id: "",
    name: "",
    isPinned: false,
    fields: [],
    editorVisible: true,
    cancelVisible: true
  };

  function createField(type) {
    const controls = {
      ".field-order": {
        textContent: "",
        setAttribute(name, value) {
          this[name] = value;
        }
      },
      ".field-selector": { value: "" },
      ".field-value": { value: "" },
      ".field-value-type": { value: "" },
      ".field-values-list": createValuesListSelect(),
      ".field-value-toggle": { hidden: true }
    };
    if (type === "click") {
      delete controls[".field-value"];
    }
    if (type === "pause") {
      delete controls[".field-selector"];
      delete controls[".field-value"];
      controls[".field-duration"] = { value: "" };
    }
    const listeners = {};
    const field = {
      dataset: { fieldType: type },
      listeners,
      classList: {
        values: new Set(),
        add(name) { this.values.add(name); },
        remove(name) { this.values.delete(name); }
      },
      querySelector(selector) {
        return controls[selector];
      },
      insertBefore(element) {
        this.dragHandle = element;
      },
      addEventListener(type, listener) {
        listeners[type] = listener;
      },
      getBoundingClientRect() {
        return { top: 0, height: 20 };
      },
      get nextElementSibling() {
        return state.fields[state.fields.indexOf(this) + 1] || null;
      },
      matches() {
        return false;
      },
      find(selector) {
        const control = controls[selector];
        return {
          val(value) {
            if (value !== undefined) control.value = value;
            return control.value;
          }
        };
      }
    };
    return field;
  }

  const templateTypes = {
    fieldTemplate: "textbox",
    selectFieldTemplate: "select",
    toggleFieldTemplate: "toggle",
    radioFieldTemplate: "radio",
    clickFieldTemplate: "click",
    pauseFieldTemplate: "pause"
  };
  const document = {
    createElement(tagName) {
      const listeners = {};
      return {
        tagName,
        value: "",
        textContent: "",
        listeners,
        setAttribute(name, value) {
          this[name] = value;
        },
        addEventListener(type, listener) {
          listeners[type] = listener;
        }
      };
    },
    querySelectorAll(selector) {
      return selector === ".field-values-list"
        ? state.fields.map(field => field.querySelector(selector)).filter(Boolean)
        : [];
    },
    getElementById(id) {
      if (id === "urlPathControl") {
        return { getVal: () => ({ urlPartType: "full-url", url: "https://example.test" }), setVal() {} };
      }
      if (id === "fieldsContainer") {
        return {
          appendChild(field) {
            state.fields.push(field);
          },
          insertBefore(field, reference) {
            const currentIndex = state.fields.indexOf(field);
            if (currentIndex !== -1) {
              state.fields.splice(currentIndex, 1);
            }
            const referenceIndex = reference ? state.fields.indexOf(reference) : -1;
            state.fields.splice(referenceIndex === -1 ? state.fields.length : referenceIndex, 0, field);
          }
        };
      }
      if (templateTypes[id]) {
        const type = templateTypes[id];
        return { firstElementChild: { cloneNode: () => createField(type) } };
      }
      return null;
    }
  };

  function $(selector) {
    if (selector === document) {
      return { ready() {} };
    }
    return {
      val(value) {
        if (selector === "#txtActionSetId") {
          if (value !== undefined) state.id = value;
          return state.id;
        }
        if (selector === "#txtSetName") {
          if (value !== undefined) state.name = value;
          return state.name;
        }
      },
      is() {
        return state.isPinned;
      },
      text() {},
      prop(name, value) {
        if (name === "checked") state.isPinned = value;
      },
      empty() {
        if (selector === "#fieldsContainer") state.fields.length = 0;
        return this;
      },
      hide() {
        if (selector === "#divActionSetDetails") state.editorVisible = false;
        if (selector === "#btnActionSetCancel") state.cancelVisible = false;
        return this;
      },
      show() {
        if (selector === "#divActionSetDetails") state.editorVisible = true;
        if (selector === "#btnActionSetCancel") state.cancelVisible = true;
        return this;
      },
      find(childSelector) {
        if (selector === "#fieldsContainer" && childSelector === ".frm-field") {
          return {
            each(callback) {
              state.fields.forEach(field => callback.call(field));
            }
          };
        }
        const field = selector;
        return field.find(childSelector);
      }
    };
  }
  $.fn = {};
  $.ready = () => {};

  const context = {
    $,
    document,
    crypto: { randomUUID: () => "new-id" },
    DRE: {
      ValuesListRepository: {
        async getAll() {
          return [{ id: "source-list", name: "First Names" }];
        }
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "popup.js"), "utf8"), context);
  return { context, state };
}

function createValuesListSelect() {
  const options = [];
  let value = "";
  return {
    options,
    get value() { return value; },
    set value(nextValue) {
      value = options.some(option => option.value === nextValue) ? nextValue : "";
    },
    replaceChildren() {
      options.length = 0;
      value = "";
    },
    appendChild(option) {
      options.push(option);
      if (options.length === 1) {
        value = option.value;
      }
    }
  };
}

test("field templates show an accessible icon for each supported type", () => {
  const popupHtml = fs.readFileSync(path.join(appPath, "popup.html"), "utf8");
  const templates = {
    fieldTemplate: ["textbox", "Text field", "input-cursor-text"],
    selectFieldTemplate: ["select", "Select field", "menu-button-wide"],
    toggleFieldTemplate: ["toggle", "Checkbox field", "toggle-on"],
    radioFieldTemplate: ["radio", "Radio field", "ui-radios"],
    clickFieldTemplate: ["click", "Click action", "cursor-fill"],
    pauseFieldTemplate: ["pause", "Pause action", "pause-fill"]
  };

  for (const [templateId, [type, label, icon]] of Object.entries(templates)) {
    const template = popupHtml.match(new RegExp(
      `<div id="${templateId}" hidden>\\s*<div class="[^"]*frm-field[^"]*" data-field-type="${type}">([\\s\\S]*?)<\\/div>\\s*<\\/div>`
    ));
    assert.ok(template, `expected a ${type} field template`);
    assert.match(template[1], /<span class="field-order" role="img" aria-label="Field 1">1\.<\/span>\s*<span class="field-type-icon[^"]*"/);
    assert.match(template[1], new RegExp(
      `<span class="field-type-icon[^"]*" role="img" aria-label="${label}" title="${label}">\\s*<i class="bi bi-${icon}" aria-hidden="true"><\\/i>\\s*<\\/span>`
    ));
    assert.equal(
      (template[1].match(/class="field-selector-control"/g) || []).length,
      type === "pause" ? 0 : 1,
      `expected a selector dropdown for ${type === "pause" ? "no " : ""}${type} fields`
    );
    if (type !== "pause") {
      assert.match(template[1], /class="field-selector-toggle"[^>]*aria-expanded="false"/);
      assert.match(template[1], /class="field-selector-options" role="listbox" hidden/);
    }
  }

  assert.equal((popupHtml.match(/class="field-value-control"/g) || []).length, 3);
  assert.equal((popupHtml.match(/class="field-value-toggle"/g) || []).length, 3);
  assert.equal((popupHtml.match(/<option value="random">Random<\/option>/g) || []).length, 2);
  const textboxTemplateStart = popupHtml.indexOf('<div id="fieldTemplate" hidden>');
  const selectTemplateStart = popupHtml.indexOf('<div id="selectFieldTemplate" hidden>');
  const textboxTemplate = popupHtml.slice(textboxTemplateStart, selectTemplateStart);
  assert.ok(textboxTemplateStart >= 0 && selectTemplateStart > textboxTemplateStart, "expected a textbox field template");
  assert.match(textboxTemplate, /class="field-values-list form-select form-select-sm"/);
  assert.match(textboxTemplate, /class="field-value-control">[\s\S]*class="field-value-toggle"[^>]*hidden[\s\S]*class="field-value-options" role="listbox" hidden/);
  assert.match(textboxTemplate, /<input type="text" class="field-value[^"]*"[^>]*\/>/);
  const style = fs.readFileSync(path.join(appPath, "style.css"), "utf8");
  assert.match(style, /body\s*\{\s*width:\s*750px;/);
  assert.match(style, /\.frm-field\[data-field-type="textbox"\] \.field-value\s*\{\s*grid-column:\s*6;/);
  assert.match(style, /\.frm-field \.field-values-list\s*\{\s*grid-column:\s*5;/);
  assert.match(style, /\.frm-field\.radio-field \.field-value\s*\{\s*grid-column:\s*6;/);
  assert.match(style, /\.frm-field\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*20px max-content 18px minmax\(0, 1\.25fr\) 88px minmax\(0, 1fr\) 72px;/);
  assert.match(style, /\.frm-field \.field-value-control\s*\{\s*grid-column:\s*6;/);
  const radioTemplateStart = popupHtml.indexOf('<div id="radioFieldTemplate" hidden>');
  const clickTemplateStart = popupHtml.indexOf('<div id="clickFieldTemplate" hidden>');
  const radioTemplate = popupHtml.slice(radioTemplateStart, clickTemplateStart);
  assert.ok(radioTemplateStart >= 0 && clickTemplateStart > radioTemplateStart, "expected a radio field template");
  assert.match(radioTemplate, /class="field-value[^"]*" placeholder="value"/);
  assert.match(radioTemplate, /class="field-value-control">[\s\S]*class="field-value-toggle"[^>]*aria-expanded="false"[\s\S]*class="field-value-options" role="listbox" hidden/);

  assert.match(popupHtml, /id="btnAddClick"[^>]*class="[^"]*darker-green-circle[^"]*"[^>]*>\+ Click<\/a>/);
  const clickTemplate = popupHtml.match(/<div id="clickFieldTemplate" hidden>\s*<div class="frm-field click-field" data-field-type="click">([\s\S]*?)<\/div>\s*<\/div>/);
  assert.ok(clickTemplate, "expected a click action template");
  assert.equal((clickTemplate[1].match(/class="field-selector form-control/g) || []).length, 1);
  assert.doesNotMatch(clickTemplate[1], /class="field-value/);

  assert.match(popupHtml, /id="btnAddPause"[^>]*>\+ Pause<\/a>/);
  const pauseTemplate = popupHtml.match(/<div id="pauseFieldTemplate" hidden>\s*<div class="[^"]*frm-field[^"]*" data-field-type="pause">([\s\S]*?)<\/div>\s*<\/div>/);
  assert.ok(pauseTemplate, "expected a pause action template");
  assert.equal((pauseTemplate[1].match(/type="text"/g) || []).length, 1);
  assert.match(pauseTemplate[1], /class="field-duration[^"]*"[^>]*placeholder="duration \(ms\)"/);
  assert.doesNotMatch(pauseTemplate[1], /field-selector|field-value-type|class="field-value/);
  assert.match(fs.readFileSync(path.join(appPath, "style.css"), "utf8"), /\.pause-field-icon\s*\{\s*color:\s*#14532d;/);
});

test("random Select chooses an enabled option on every run and dispatches form events", () => {
  const randomValues = [0, 0.99];
  const disabledGroup = { tagName: "OPTGROUP", disabled: true };
  const options = [
    { value: "disabled", text: "Disabled", disabled: true },
    { value: "first", text: "First" },
    { value: "group-disabled", text: "Group disabled", parentElement: disabledGroup },
    { value: "last", text: "Last" }
  ];
  const select = {
    tagName: "SELECT",
    options,
    selectedIndex: -1,
    events: [],
    dispatchEvent(event) { this.events.push(event.type); }
  };
  const listener = loadContentScript({ "#country": [select] }, [], [], setTimeout, {}, () => randomValues.shift());
  let response;
  const run = () => listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "select", selector: "#country", valueType: "random", value: "ignored" }]
  } }, null, value => { response = value; });

  run();
  assert.equal(select.selectedIndex, 1);
  assert.deepEqual(select.events, ["input", "change"]);
  run();
  assert.equal(select.selectedIndex, 3);
  assert.deepEqual(select.events, ["input", "change", "input", "change"]);
  assert.equal(response.status, "Success!");
});

test("random Select reports empty, disabled, and disabled-control choices", () => {
  const empty = { tagName: "SELECT", options: [], selectedIndex: -1 };
  const disabledOption = { value: "disabled", disabled: true };
  const allDisabled = { tagName: "SELECT", options: [disabledOption], selectedIndex: -1 };
  const disabledSelect = { tagName: "SELECT", options: [{ value: "available" }], disabled: true, selectedIndex: -1 };
  const listener = loadContentScript({
    "#empty": [empty],
    "#disabled": [allDisabled],
    "#disabled-select": [disabledSelect]
  });
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: { values: [
    { type: "select", selector: "#empty", valueType: "random" },
    { type: "select", selector: "#disabled", valueType: "random" },
    { type: "select", selector: "#disabled-select", valueType: "random" }
  ] } }, null, value => { response = value; });

  assert.equal(empty.selectedIndex, -1);
  assert.equal(allDisabled.selectedIndex, -1);
  assert.equal(disabledSelect.selectedIndex, -1);
  assert.equal((response.status.match(/no enabled options/g) || []).length, 3);
});

test("selector suggestions include unique IDs and named radio groups only for the requested type", () => {
  const textInput = { id: "name" };
  const selectInput = { id: "country" };
  const checkbox = { id: "terms" };
  const radio1 = { id: "choice-one", name: "contact" };
  const radio2 = { id: "choice-two", name: "contact" };
  const radio3 = { id: "delivery", name: "delivery" };
  const unnamedRadio = { id: "unnamed" };
  const emptyNameRadio = { id: "empty-name", name: "" };
  const button = { id: "submit" };
  const textboxSelector = 'input:not([type]), input[type="text"], input[type="email"], input[type="password"], input[type="search"], input[type="tel"], input[type="url"], input[type="number"], input[type="date"], input[type="datetime-local"], input[type="month"], input[type="time"], input[type="week"], textarea';
  const listener = loadContentScript({}, [], [], setTimeout, {
    [textboxSelector]: [textInput, { id: "" }, textInput],
    select: [selectInput],
    'input[type="checkbox"]': [checkbox],
    'input[type="radio"]': [radio1, radio2, radio3, unnamedRadio, emptyNameRadio],
    'button, a[href], input[type="button"], input[type="submit"], input[type="reset"]': [button]
  });

  test("random Radio chooses from its full form group and leaves same-name radios in other forms alone", () => {
    const first = createRadio("first");
    const selected = createRadio("selected");
    const otherFormRadio = createRadio("other-form");
    const form = {};
    const otherForm = {};
    const radios = [first, selected, otherFormRadio];
    radios.forEach(radio => { radio.name = "contact"; });
    first.form = form;
    selected.form = form;
    otherFormRadio.form = otherForm;
    const root = {
      querySelectorAll() { return radios; }
    };
    radios.forEach(radio => { radio.getRootNode = () => root; });
    const listener = loadContentScript({ "#one-radio": [first] }, [], [], setTimeout, {}, () => 0.99);
    let response;
    listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
      values: [{ type: "radio", selector: "#one-radio", valueType: "random" }]
    } }, null, value => { response = value; });

    assert.deepEqual([first.checked, selected.checked, otherFormRadio.checked], [false, true, false]);
    assert.deepEqual(selected.events, ["input", "change"]);
    assert.equal(response.status, "Success!");
  });

  test("random Radio reports ambiguous, unnamed, and empty or disabled groups", () => {
    const firstGroup = createRadio("first");
    const secondGroup = createRadio("second");
    firstGroup.name = "first";
    secondGroup.name = "second";
    const unnamed = createRadio("unnamed");
    unnamed.name = "";
    const disabled = createRadio("disabled");
    disabled.name = "disabled";
    disabled.disabled = true;
    const noOptions = createRadio("disabled");
    noOptions.name = "disabled";
    noOptions.disabled = true;
    const listener = loadContentScript({
      "#ambiguous": [firstGroup, secondGroup],
      "#unnamed": [unnamed],
      "#disabled": [disabled, noOptions]
    });
    let response;
    listener({ action: "FILL_STORED_DATA_BEGIN", payload: { values: [
      { type: "radio", selector: "#ambiguous", valueType: "random" },
      { type: "radio", selector: "#unnamed", valueType: "random" },
      { type: "radio", selector: "#disabled", valueType: "random" }
    ] } }, null, value => { response = value; });

    assert.equal(response.status.match(/matched radios from multiple groups/)?.length, 1);
    assert.equal(response.status.match(/does not identify a named radio group/)?.length, 1);
    assert.equal(response.status.match(/no enabled radios in group/)?.length, 1);
    assert.deepEqual([firstGroup.checked, secondGroup.checked, unnamed.checked, disabled.checked, noOptions.checked],
      [false, false, false, false, false]);
  });

  for (const [inputType, expectedId] of [
    ["textbox", "name"],
    ["select", "country"],
    ["toggle", "terms"],
    ["click", "submit"]
  ]) {
    let response;
    listener({ action: "GET_SELECTOR_OPTIONS", inputType }, null, value => { response = value; });
    assert.deepEqual(JSON.parse(JSON.stringify(response.options)), [expectedId]);
  }

  let response;
  listener({ action: "GET_SELECTOR_OPTIONS", inputType: "pause" }, null, value => { response = value; });
  assert.deepEqual(JSON.parse(JSON.stringify(response.options)), []);

  listener({ action: "GET_SELECTOR_OPTIONS", inputType: "radio" }, null, value => { response = value; });
  assert.deepEqual(JSON.parse(JSON.stringify(response.options)), [
    'input[type="radio"][name=contact]',
    'input[type="radio"][name=delivery]'
  ]);
});

test("radio selector suggestions escape names, feed the value picker, and work in the runtime", () => {
  const name = 'team"one';
  const selector = 'input[type="radio"][name=team\\"one]';
  const form = {};
  const first = createRadio("email", [createLabel("Email")]);
  const second = createRadio("phone", [createLabel("Phone")]);
  [first, second].forEach(radio => {
    radio.name = name;
    radio.form = form;
  });
  const listener = loadContentScript({ [selector]: [first, second] }, [], [], setTimeout, {
    'input[type="radio"]': [first, second],
    [selector]: [first, second]
  });

  let response;
  listener({ action: "GET_SELECTOR_OPTIONS", inputType: "radio" }, null, value => { response = value; });
  const [groupSelector] = JSON.parse(JSON.stringify(response.options));
  assert.equal(groupSelector, selector);

  listener({ action: "GET_FIELD_VALUE_OPTIONS", selector: groupSelector, inputType: "radio" }, null, value => {
    response = value;
  });
  const options = JSON.parse(JSON.stringify(response.options));
  assert.deepEqual(options, [
    { value: "email", text: "Email", number: 1 },
    { value: "phone", text: "Phone", number: 2 }
  ]);

  listener({ action: "FILL_STORED_DATA_BEGIN", payload: { values: [
    { type: "radio", selector: groupSelector, valueType: "number", value: "2" }
  ] } }, null, value => { response = value; });
  assert.equal(first.checked, false);
  assert.equal(second.checked, true);
  assert.deepEqual(second.events, ["input", "change"]);
  assert.equal(response.status, "Success!");
});

test("demo selector suggestions also use radio groups without changing other selector types", () => {
  let messageListener;
  const firstRadio = { id: "first", name: "contact" };
  const secondRadio = { id: "second", name: "contact" };
  const unnamedRadio = { id: "unnamed", name: "" };
  const select = { id: "country" };
  const context = {
    chrome: {
      tabs: {
        getCurrent(callback) {
          callback({ id: 7 });
        }
      },
      runtime: {
        onMessage: {
          addListener(listener) {
            messageListener = listener;
          }
        }
      }
    },
    document: {
      querySelectorAll(selector) {
        return selector === 'input[type="radio"]'
          ? [firstRadio, secondRadio, unnamedRadio]
          : selector === "select" ? [select] : [];
      }
    },
    CSS: {
      escape(value) {
        return String(value).replace(/[^a-zA-Z0-9_-]/g, character => `\\${character}`);
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "demo.js"), "utf8"), context);

  const request = inputType => {
    let response;
    messageListener({ action: "GET_DEMO_SELECTOR_OPTIONS", tabId: 7, inputType }, null, value => {
      response = value;
    });
    return JSON.parse(JSON.stringify(response.options));
  };
  assert.deepEqual(request("radio"), ['input[type="radio"][name=contact]']);
  assert.deepEqual(request("select"), ["country"]);
});

test("Select value options support Value, Text, and 1-based Number criteria", () => {
  const first = { value: "ca", text: "Canada" };
  const second = { value: "us", text: "United States" };
  const select = { tagName: "SELECT", options: [first, second] };
  const listener = loadContentScript({}, [], [], setTimeout, {
    "#country": [select]
  });
  let response;
  listener({ action: "GET_FIELD_VALUE_OPTIONS", selector: "#country", inputType: "select" }, null, value => {
    response = value;
  });

  const options = JSON.parse(JSON.stringify(response.options));
  assert.deepEqual(options, [
    { value: "ca", text: "Canada", number: 1 },
    { value: "us", text: "United States", number: 2 }
  ]);
  assert.deepEqual(
    ["value", "text", "number"].map(type =>
      listener.getFieldValueOptionValues(options, type).map(option => option.value)
    ),
    [["ca", "us"], ["Canada", "United States"], ["1", "2"]]
  );
});

test("Radio value options include only selector matches and visible associated labels", () => {
  const form = {};
  const first = createRadio("email", [createLabel("Email")]);
  const second = createRadio("phone", [createLabel(" Phone   call ")]);
  const hidden = createRadio("fax", [createLabel("Fax", false)]);
  const otherGroup = createRadio("other", [createLabel("Other group")]);
  [first, second, hidden].forEach(radio => {
    radio.name = "contact";
    radio.form = form;
  });
  otherGroup.name = "delivery";
  otherGroup.form = form;
  const listener = loadContentScript({}, [], [], setTimeout, {
    "#contact-options": [first, second, hidden],
    "#one-option": [second],
    "#multiple-groups": [first, otherGroup]
  });

  let response;
  listener({ action: "GET_FIELD_VALUE_OPTIONS", selector: "#contact-options", inputType: "radio" }, null, value => {
    response = value;
  });
  const options = JSON.parse(JSON.stringify(response.options));
  assert.deepEqual(options, [
    { value: "email", text: "Email", number: 1 },
    { value: "phone", text: "Phone call", number: 2 },
    { value: "fax", text: null, number: 3 }
  ]);
  assert.deepEqual(
    ["value", "text", "number"].map(type =>
      listener.getFieldValueOptionValues(options, type).map(option => option.value)
    ),
    [["email", "phone", "fax"], ["Email", "Phone call"], ["1", "2", "3"]]
  );

  listener({ action: "GET_FIELD_VALUE_OPTIONS", selector: "#one-option", inputType: "radio" }, null, value => {
    response = value;
  });
  assert.deepEqual(JSON.parse(JSON.stringify(response.options)), [
    { value: "phone", text: "Phone call", number: 1 }
  ]);
  listener({ action: "GET_FIELD_VALUE_OPTIONS", selector: "#multiple-groups", inputType: "radio" }, null, value => {
    response = value;
  });
  assert.deepEqual(JSON.parse(JSON.stringify(response.options)), []);
});

test("value options refresh for changed selectors and criteria and omit ambiguous or missing targets", () => {
  const first = { tagName: "SELECT", options: [{ value: "a", text: "Alpha" }] };
  const second = { tagName: "SELECT", options: [{ value: "b", text: "Beta" }] };
  const listener = loadContentScript({}, [], [], setTimeout, {
    "#first": [first],
    "#second": [second],
    "select": [first, second],
    "#empty": [{ tagName: "SELECT", options: [] }],
    "#not-select": [{ tagName: "DIV" }]
  });
  const readOptions = selector => {
    let response;
    listener({ action: "GET_FIELD_VALUE_OPTIONS", selector, inputType: "select" }, null, value => {
      response = value;
    });
    return JSON.parse(JSON.stringify(response.options));
  };

  const firstOptions = readOptions("#first");
  const secondOptions = readOptions("#second");
  assert.deepEqual(firstOptions, [{ value: "a", text: "Alpha", number: 1 }]);
  assert.deepEqual(secondOptions, [{ value: "b", text: "Beta", number: 1 }]);
  assert.equal(listener.getFieldValueOptionValues(firstOptions, "value")[0].value, "a");
  assert.equal(listener.getFieldValueOptionValues(firstOptions, "text")[0].value, "Alpha");
  assert.equal(listener.getFieldValueOptionValues(firstOptions, "number")[0].value, "1");
  assert.deepEqual(readOptions("select"), []);
  assert.deepEqual(readOptions("#empty"), []);
  assert.deepEqual(readOptions("#missing"), []);
  assert.deepEqual(readOptions("#not-select"), []);
});

test("value picker renders the current selector and value criterion", async () => {
  const requests = [];
  const displayed = [];
  let selector = "#country";
  let valueType = "value";
  let activeTab = { id: 5, url: "https://example.test" };
  const field = {
    dataset: { fieldType: "select" },
    querySelector(query) {
      if (query === ".field-selector") return { value: selector };
      if (query === ".field-value-type") return { value: valueType };
    }
  };
  const optionsList = {
    hidden: false,
    replaceChildren(message) {
      displayed.length = 0;
      displayed.push(message.textContent);
    },
    appendChild(option) {
      displayed.push(option.textContent);
    }
  };
  Object.defineProperty(optionsList, "textContent", {
    set(value) {
      if (value === "") displayed.length = 0;
    }
  });
  const input = { value: "" };
  const icon = { classList: { replace() {} } };
  const toggle = { setAttribute() {}, querySelector: () => icon };
  const valueControl = {
    classList: { contains: () => true },
    closest: () => field,
    querySelector(query) {
      if (query === ".field-value-options") return optionsList;
      if (query === ".field-value-toggle") return toggle;
      if (query === ".field-value") return input;
    }
  };
  const document = {
    createElement() {
      return {
        dataset: {},
        setAttribute() {},
        addEventListener() {},
        textContent: ""
      };
    }
  };
  const context = {
    $: () => ({ ready() {} }),
    document,
    chrome: {
      tabs: {
        async query() { return activeTab ? [activeTab] : []; },
        async sendMessage(tabId, message) {
          requests.push(message);
          return { options: message.selector === "#country"
            ? [{ value: "ca", text: "Canada", number: 1 }]
            : [{ value: "large", text: "Large", number: 1 }] };
        }
      },
      runtime: { getURL: path => `chrome-extension://test/${path}` }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "utils", "field-value-options.js"), "utf8"), context);
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "popup.js"), "utf8"), context);

  await context.loadFieldValueOptions(valueControl);
  assert.deepEqual(displayed, ["ca"]);

  valueType = "text";
  await context.loadFieldValueOptions(valueControl);
  assert.deepEqual(displayed, ["Canada"]);

  selector = "#size";
  valueType = "number";
  await context.loadFieldValueOptions(valueControl);
  assert.deepEqual(displayed, ["1"]);
  assert.deepEqual(requests.map(request => request.selector), ["#country", "#country", "#size"]);
  assert.deepEqual(requests.map(request => request.inputType), ["select", "select", "select"]);

  selector = "";
  await context.loadFieldValueOptions(valueControl);
  assert.deepEqual(displayed, ["Choose a control first."]);
  assert.equal(requests.length, 3);

  selector = "#country";
  activeTab = null;
  await context.loadFieldValueOptions(valueControl);
  assert.deepEqual(displayed, ["No active page found."]);
});

test("Radio group selector uses the popup value picker and refreshes Value, Text, and Number", async () => {
  const requests = [];
  const displayed = [];
  const groupSelector = 'input[type="radio"][name=contact]';
  let valueType = "value";
  const selectorInput = { value: "" };
  const valueTypeInput = { get value() { return valueType; } };
  const field = {
    dataset: { fieldType: "radio" },
    querySelector(query) {
      if (query === ".field-selector") return selectorInput;
      if (query === ".field-value-type") return valueTypeInput;
    }
  };
  const optionsList = {
    hidden: true,
    replaceChildren(message) {
      displayed.length = 0;
      displayed.push(message.textContent);
    },
    appendChild(option) {
      displayed.push(option.textContent);
    }
  };
  Object.defineProperty(optionsList, "textContent", {
    set(value) {
      if (value === "") displayed.length = 0;
    }
  });
  const valueInput = { value: "" };
  const icon = { classList: { replace() {} } };
  const toggle = { setAttribute() {}, querySelector: () => icon };
  const valueControl = {
    classList: {
      isOpen: false,
      contains(className) { return className === "is-open" && this.isOpen; },
      add(className) { if (className === "is-open") this.isOpen = true; },
      remove(className) { if (className === "is-open") this.isOpen = false; }
    },
    closest: () => field,
    querySelector(query) {
      if (query === ".field-value-options") return optionsList;
      if (query === ".field-value-toggle") return toggle;
      if (query === ".field-value") return valueInput;
    }
  };
  field.querySelector = query => {
    if (query === ".field-selector") return selectorInput;
    if (query === ".field-value-type") return valueTypeInput;
    if (query === ".field-value-control") return valueControl;
  };
  const document = {
    querySelectorAll() { return []; },
    createElement() {
      return {
        dataset: {},
        setAttribute() {},
        addEventListener() {},
        textContent: ""
      };
    }
  };
  const context = {
    $: () => ({ ready() {} }),
    document,
    chrome: {
      tabs: {
        async query() { return [{ id: 5, url: "https://example.test" }]; },
        async sendMessage(tabId, message) {
          requests.push(message);
          return {
            options: [
              { value: "email", text: "Email", number: 1 },
              { value: "phone", text: "Phone", number: 2 }
            ]
          };
        }
      },
      runtime: { getURL: path => `chrome-extension://test/${path}` }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "utils", "field-value-options.js"), "utf8"), context);
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "popup.js"), "utf8"), context);

  await context.toggleFieldValueOptions(valueControl);
  assert.deepEqual(displayed, ["Choose a control first."]);
  selectorInput.value = groupSelector;
  context.refreshOpenFieldValueOptions(field);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(displayed, ["email", "phone"]);
  assert.deepEqual(JSON.parse(JSON.stringify(requests[0])), {
    inputType: "radio",
    selector: groupSelector,
    action: "GET_FIELD_VALUE_OPTIONS"
  });

  for (const [type, expected] of [
    ["text", ["Email", "Phone"]],
    ["number", ["1", "2"]]
  ]) {
    valueType = type;
    context.refreshOpenFieldValueOptions(field);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(displayed, expected);
  }
  assert.equal(requests.length, 3);
});

test("Demo opens its static page and the page has the requested named controls", () => {
  const popupHtml = fs.readFileSync(path.join(appPath, "popup.html"), "utf8");
  const popupScript = fs.readFileSync(path.join(appPath, "popup.js"), "utf8");
  const demoHtml = fs.readFileSync(path.join(appPath, "demo.html"), "utf8");
  const demoScript = fs.readFileSync(path.join(appPath, "demo.js"), "utf8");
  const countTags = pattern => [...demoHtml.matchAll(pattern)].length;
  const controls = [
    ...demoHtml.matchAll(/<(input|select|textarea|button|a)\b([^>]*)>/g)
  ];

  assert.match(popupHtml, /<div class="top-menu">[\s\S]*?id="btnManageActionSets"[\s\S]*?id="btnDemo"[^>]*class="href-button"/);
  assert.match(popupScript, /chrome\.tabs\.create\(\{\s*url:\s*chrome\.runtime\.getURL\("demo\.html"\)\s*\}\)/);
  assert.match(popupScript, /GET_DEMO_SELECTOR_OPTIONS/);
  assert.match(demoHtml, /<script src="demo\.js"><\/script>/);
  assert.equal(countTags(/<input\b[^>]*type="text"[^>]*>/g), 7);
  assert.equal(countTags(/<select\b/g), 5);
  assert.equal(countTags(/<fieldset\b/g), 3);
  assert.equal(countTags(/<input\b[^>]*type="radio"[^>]*>/g), 10);
  assert.equal(countTags(/<input\b[^>]*type="checkbox"[^>]*>/g), 3);
  assert.equal(countTags(/<button\b/g), 5);
  assert.equal(countTags(/<a\b/g), 4);
  assert.equal(countTags(/<textarea\b/g), 2);

  for (const [, tag, attributes] of controls) {
    assert.match(attributes, /\bid="[^"]+"/, `${tag} must have an ID`);
    assert.match(attributes, /\bname="[^"]+"/, `${tag} must have a name`);
  }
  for (const match of demoHtml.matchAll(/<select\b[^>]*>([\s\S]*?)<\/select>/g)) {
    const optionCount = [...match[1].matchAll(/<option\b/g)].length;
    assert.ok(optionCount >= 3 && optionCount <= 8, `select has ${optionCount} options`);
  }
  for (const match of demoHtml.matchAll(/<fieldset\b[^>]*>([\s\S]*?)<\/fieldset>/g)) {
    const radioCount = [...match[1].matchAll(/type="radio"/g)].length;
    assert.ok(radioCount >= 3 && radioCount <= 4, `radio group has ${radioCount} options`);
  }

  let messageListener;
  const demoContext = {
    chrome: {
      tabs: { getCurrent(callback) { callback({ id: 42 }); } },
      runtime: { onMessage: { addListener(listener) { messageListener = listener; } } }
    },
    document: {
      querySelectorAll(selector) {
        return selector === 'input[type="checkbox"]' ? [{ id: "demo-subscribe" }] : [];
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "utils", "field-value-options.js"), "utf8"), demoContext);
  vm.runInNewContext(demoScript, demoContext);
  let response;
  messageListener({
    action: "GET_DEMO_SELECTOR_OPTIONS",
    inputType: "toggle",
    tabId: 42
  }, null, value => { response = value; });
  assert.deepEqual(JSON.parse(JSON.stringify(response.options)), ["demo-subscribe"]);

  const demoSelect = {
    tagName: "SELECT",
    options: [{ value: "ca", text: "Canada" }]
  };
  demoContext.document.querySelectorAll = selector =>
    selector === "#demo-country" ? [demoSelect] : [];
  messageListener({
    action: "GET_DEMO_FIELD_VALUE_OPTIONS",
    inputType: "select",
    selector: "#demo-country",
    tabId: 42
  }, null, value => { response = value; });
  assert.deepEqual(JSON.parse(JSON.stringify(response.options)), [
    { value: "ca", text: "Canada", number: 1 }
  ]);
});

test("ActionSet field controls share a responsive aligned layout", () => {
  const popupHtml = fs.readFileSync(path.join(appPath, "popup.html"), "utf8");
  const style = fs.readFileSync(path.join(appPath, "style.css"), "utf8");
  const addButtons = popupHtml.match(
    /<div class="field-add-buttons">\s*<div class="field-add-standard-buttons">([\s\S]*?)<\/div>\s*<div class="field-add-action-buttons">([\s\S]*?)<\/div>\s*<\/div>/
  );

  assert.ok(addButtons, "expected a shared add-button container");
  assert.deepEqual(
    [...addButtons[1].matchAll(/id="(btnAddField|btnAddSelectValue|btnAddToggle|btnAddRadio)"/g)]
      .map(match => match[1]),
    ["btnAddField", "btnAddSelectValue", "btnAddToggle", "btnAddRadio"]
  );
  assert.deepEqual(
    [...addButtons[2].matchAll(/id="(btnAddClick|btnAddPause)"/g)]
      .map(match => match[1]),
    ["btnAddClick", "btnAddPause"]
  );
  assert.deepEqual(
    [...`${addButtons[1]}${addButtons[2]}`.matchAll(/id="btnAdd(?:Field|SelectValue|Toggle|Radio|Click|Pause)"[^>]*>([^<]+)<\/a>/g)]
      .map(match => match[1]),
    ["+ Textbox", "+ Select", "+ Toggle", "+ Radio", "+ Click", "+ Pause"]
  );
  assert.match(style, /\.field-add-buttons\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*minmax\(0,\s*2fr\)\s+minmax\(0,\s*1fr\);/);
  assert.match(style, /\.field-add-standard-buttons\s*\{\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(style, /\.field-add-action-buttons\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(style, /@media\s*\(max-width:\s*620px\)\s*\{\s*\.field-add-buttons\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);\s*\}\s*\.field-add-action-buttons\s*\{\s*justify-self:\s*end;\s*width:\s*min\(100%,\s*240px\);/);
  assert.match(style, /\.field-add-buttons \.button-custom-small\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*24px;[^}]*height:\s*24px;[^}]*white-space:\s*normal;/);
  assert.match(style, /\.frm-field\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*20px[^;]*72px;/);
  assert.match(style, /\.field-drag-handle\s*\{[^}]*grid-column:\s*1;[^}]*cursor:\s*grab;/);
  assert.match(style, /\.frm-field \.btn-remove-field\s*\{[^}]*grid-column:\s*7;[^}]*width:\s*72px;/);
  assert.match(style, /#fieldsContainer \.frm-field \.form-control:not\(:focus\),\s*#fieldsContainer \.frm-field \.form-select:not\(:focus\)\s*\{\s*border-color:\s*#9ca3aa;/);
  assert.match(style, /#chbxIsPinned\.form-check-input:not\(:checked\)\s*\{\s*border-color:\s*#9ca3aa;/);
  assert.match(style, /#txtSetName\.form-control:not\(:focus\),\s*#urlPathControl \.url-input-row \.form-control:not\(:focus\)\s*\{\s*border-color:\s*#9ca3aa;/);
});

test("ActionSet Name and Pinned columns vertically center their cells", () => {
  const { context } = createPopupContext();
  const columns = context.buildColumnsDefinition();

  assert.equal(columns.find(column => column.field === "name").vertAlign, "middle");
  assert.equal(columns.find(column => column.field === "isPinned").vertAlign, "middle");
  assert.equal(columns.find(column => column.title === "Action").vertAlign, undefined);
});

test("pinned state renders the matching pin action and icon", () => {
  const { context } = createPopupContext();

  for (const [isPinned, expectedAction, expectedTitle, expectedIcon] of [
    [true, "btn-unpin", "Unpin", "bi-pin-angle-fill"],
    [false, "btn-pin", "Pin", "bi-pin-angle"]
  ]) {
    const rowData = context.actionSetEntityToGridItem({ id: "set-1", isPinned });
    const buttons = context.buttonsCellFormatter({
      getRow: () => ({ getData: () => rowData })
    });

    assert.equal(rowData.isPinned, isPinned ? "Yes" : "No");
    assert.match(buttons, new RegExp(`class="[^"]*${expectedAction}`));
    assert.match(buttons, new RegExp(`title="${expectedTitle}"`));
    assert.match(buttons, new RegExp(`class="bi ${expectedIcon}"`));
  }
});

test("saving keeps the editor open for repeat saves until Cancel closes it", async () => {
  const { context, state } = createPopupContext();
  const savedActionSets = [];
  const upsertCalls = [];
  let gridData = [];
  context.DRE = {
    ActionSetRepository: {
      async upsert(item) {
        upsertCalls.push(item);
        const index = savedActionSets.findIndex(saved => saved.id === item.id);
        if (index === -1) savedActionSets.push(item);
        else savedActionSets[index] = item;
      },
      async getAll() {
        return savedActionSets;
      }
    },
    ValuesListRepository: {
      async getAll() {
        return [{ id: "source-list", name: "First Names" }];
      }
    }
  };
  context.testTable = { setData(data) { gridData = data; } };
  vm.runInNewContext("tableShowAll = testTable", context);
  await context.addActionSetField({ type: "textbox", selector: "#name", value: "Ada" });
  context.$("#txtSetName").val("Profile");

  await context.saveActionSet();

  assert.equal(state.editorVisible, true);
  assert.equal(state.cancelVisible, true);
  assert.equal(state.fields.length, 1);
  assert.equal(state.id, "new-id");
  assert.equal(gridData.length, 1);

  state.name = "Updated profile";
  await context.saveActionSet();
  assert.equal(upsertCalls.length, 2);
  assert.equal(savedActionSets.length, 1);
  assert.equal(upsertCalls[1].id, upsertCalls[0].id);
  assert.equal(savedActionSets[0].name, "Updated profile");

  context.cancelActionSetEdit();
  assert.equal(state.editorVisible, false);
  assert.equal(state.cancelVisible, false);
  assert.equal(state.id, "");
  assert.equal(state.fields.length, 0);
});

test("ActionSet field numbers follow the current DOM order", async () => {
  const { context, state } = createPopupContext();
  await context.addActionSetField({ type: "textbox" });
  await context.addActionSetField({ type: "select" });
  await context.addActionSetField({ type: "toggle" });
  await context.addActionSetField({ type: "click", selector: "#target" });
  await context.addActionSetField({ type: "pause", duration: "250" });

  assert.deepEqual(state.fields.map(field => field.querySelector(".field-order").textContent), ["1.", "2.", "3.", "4.", "5."]);
  assert.equal(state.fields[3].dataset.fieldType, "click");
  assert.equal(state.fields[3].querySelector(".field-selector").value, "#target");
  assert.equal(state.fields[4].dataset.fieldType, "pause");
  assert.equal(state.fields[4].querySelector(".field-duration").value, "250");

  state.fields.splice(1, 1);
  context.updateActionSetFieldNumbers();
  assert.deepEqual(state.fields.map(field => field.querySelector(".field-order").textContent), ["1.", "2.", "3.", "4."]);
  assert.deepEqual(state.fields.map(field => field.querySelector(".field-order")["aria-label"]), ["Field 1", "Field 2", "Field 3", "Field 4"]);
});

test("dragging an ActionSet field saves and executes the new order", async () => {
  const { context, state } = createPopupContext();
  const actionSetStorage = {};
  context.chrome = {
    storage: {
      local: {
        async get(keys) {
          return { [keys[0]]: actionSetStorage[keys[0]] };
        },
        async set(values) {
          Object.assign(actionSetStorage, values);
        }
      }
    }
  };
  context.DRE = context.DRE || {};
  vm.runInNewContext(
    fs.readFileSync(path.join(appPath, "modules", "action-set-repository.js"), "utf8"),
    context
  );
  context.DRE.ValuesListRepository = {
    async getAll() {
      return [];
    }
  };
  context.testTable = { setData() {} };
  vm.runInNewContext("tableShowAll = testTable", context);

  await context.addActionSetField({ type: "textbox", selector: "#name", value: "Ada" });
  await context.addActionSetField({ type: "click", selector: "#submit" });
  await context.addActionSetField({ type: "toggle", selector: "#enabled", value: true });

  const textbox = state.fields[0];
  const click = state.fields[1];
  textbox.dragHandle.listeners.dragstart({
    dataTransfer: { setData() {}, effectAllowed: "" }
  });
  click.listeners.drop({ preventDefault() {}, clientY: 15 });
  textbox.dragHandle.listeners.dragend();
  const toggle = state.fields[2];
  toggle.dragHandle.listeners.dragstart({
    dataTransfer: { setData() {}, effectAllowed: "" }
  });
  click.listeners.drop({ preventDefault() {}, clientY: 5 });
  toggle.dragHandle.listeners.dragend();
  assert.equal(textbox.dragHandle.draggable, true);
  assert.deepEqual(state.fields.map(field => field.dataset.fieldType), ["toggle", "click", "textbox"]);
  assert.deepEqual(
    state.fields.map(field => field.querySelector(".field-order").textContent),
    ["1.", "2.", "3."]
  );

  await context.saveActionSet();
  const savedActionSet = await context.DRE.ActionSetRepository.findById("new-id");
  const savedValues = JSON.parse(JSON.stringify(savedActionSet.values));
  assert.deepEqual(savedValues, [
    { type: "toggle", selector: "#enabled", value: true },
    { type: "click", selector: "#submit" },
    { type: "textbox", selector: "#name", value: "Ada" },
  ]);

  const executionOrder = [];
  class Checkbox extends FakeHTMLInputElement {
    constructor() {
      super();
      this.type = "checkbox";
      this.events = [];
    }
    dispatchEvent(event) {
      this.events.push(event.type);
      if (this.events.length === 1) {
        executionOrder.push("#enabled");
      }
    }
  }
  const listener = loadContentScript({
    "#submit": [{ click() { executionOrder.push("click"); } }],
    "#name": [{ value: "" }],
    "#enabled": [new Checkbox()]
  }, executionOrder);
  let response;
  listener({
    action: "FILL_STORED_DATA_BEGIN",
    payload: { values: savedValues }
  }, null, value => { response = value; });

  assert.deepEqual(executionOrder, ["#enabled", "click", "#name"]);
  assert.equal(response.status, "Success!");
});

test("checkbox toggle applies the stored boolean state and dispatches form events", () => {
  class Checkbox extends FakeHTMLInputElement {
    constructor() {
      super();
      this.type = "checkbox";
      this.events = [];
    }
    dispatchEvent(event) {
      this.events.push(event.type);
    }
  }

  const checkbox = new Checkbox();
  checkbox.checked = true;
  const listener = loadContentScript({ "#terms": [checkbox] });
  let response;
  for (const checked of [false, true]) {
    listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
      values: [{ type: "toggle", selector: "#terms", value: checked }]
    } }, null, value => { response = value; });
    assert.equal(checkbox.checked, checked);
  }

  assert.deepEqual(checkbox.events, ["input", "change", "input", "change"]);
  assert.equal(response.status, "Success!");
});

test("legacy untyped values still fill text controls", () => {
  const field = { value: "" };
  const listener = loadContentScript({ "#name": [field] });
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ selector: "#name", value: "Ada" }]
  } }, null, value => { response = value; });

  assert.equal(field.value, "Ada");
  assert.equal(response.status, "Success!");
});

test("ActionSet focuses each actual target before acting, including multiple matches and the selected radio", async () => {
  const events = [];
  let active;
  function addFocus(element, name) {
    element.focus = () => {
      if (active === element) return;
      if (active) events.push(`${active.name}:blur`);
      active = element;
      events.push(`${name}:focus`);
    };
    element.name = name;
    return element;
  }
  function textbox(name) {
    let value = "";
    return addFocus({
      get value() { return value; },
      set value(next) { events.push(`${name}:value`); value = next; }
    }, name);
  }
  class Input extends FakeHTMLInputElement {
    constructor(type, name, value) {
      super();
      this.type = type;
      this.value = value;
      this._checked = false;
      addFocus(this, name);
    }
    set checked(value) { events.push(`${this.name}:checked`); this._checked = value; }
    get checked() { return this._checked; }
    dispatchEvent(event) { events.push(`${this.name}:${event.type}`); }
  }
  const first = textbox("first");
  const second = textbox("second");
  const select = addFocus({
    tagName: "SELECT",
    options: [{ value: "x" }],
    set selectedIndex(value) { events.push(`select:value:${value}`); },
    dispatchEvent(event) { events.push(`select:${event.type}`); }
  }, "select");
  const toggle = new Input("checkbox", "toggle");
  const radio1 = new Input("radio", "radio1", "one");
  const radio2 = new Input("radio", "radio2", "two");
  const button = addFocus({ click() { events.push("button:click"); } }, "button");
  const listener = loadContentScript({
    ".text": [first, second], "#select": [select], "#toggle": [toggle],
    ".radio": [radio1, radio2], "#button": [button]
  });
  const response = await new Promise(resolve => listener({
    action: "FILL_STORED_DATA_BEGIN",
    payload: { values: [
      { type: "textbox", selector: ".text", value: "hello" },
      { type: "select", selector: "#select", valueType: "value", value: "x" },
      { type: "toggle", selector: "#toggle", value: true },
      { type: "pause", duration: "0" },
      { type: "radio", selector: ".radio", valueType: "value", value: "two" },
      { type: "click", selector: "#button" },
      { type: "click", selector: "#button" }
    ] }
  }, null, resolve));

  assert.equal(response.status, "Success!");
  assert.deepEqual(events, [
    "first:focus", "first:value", "first:blur", "second:focus", "second:value",
    "second:blur", "select:focus", "select:value:0", "select:input", "select:change",
    "select:blur", "toggle:focus", "toggle:checked", "toggle:input", "toggle:change",
    "toggle:blur", "radio2:focus", "radio2:checked", "radio2:input", "radio2:change",
    "radio2:blur", "button:focus", "button:click", "button:click"
  ]);
});

test("select fields retain their existing value matching and form events", () => {
  const select = {
    tagName: "SELECT",
    options: [{ value: "ca", text: "Canada" }],
    selectedIndex: -1,
    events: [],
    dispatchEvent(event) {
      this.events.push(event.type);
    }
  };
  const listener = loadContentScript({ "#country": [select] });
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "select", selector: "#country", valueType: "value", value: "ca" }]
  } }, null, value => { response = value; });

  assert.equal(select.selectedIndex, 0);
  assert.deepEqual(select.events, ["input", "change"]);
  assert.equal(response.status, "Success!");
});

test("checkbox toggle reports selectors that do not match checkboxes", () => {
  const listener = loadContentScript({ "#terms": [{ type: "text" }] });
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "toggle", selector: "#terms", value: true }]
  } }, null, value => { response = value; });

  assert.match(response.status, /not a checkbox/);
});

test("radio fields select only the input with the stored value and dispatch form events", () => {
  class Radio extends FakeHTMLInputElement {
    constructor(value) {
      super();
      this.type = "radio";
      this.value = value;
      this.checked = false;
      this.events = [];
    }
    dispatchEvent(event) {
      this.events.push(event.type);
    }
  }

  const first = new Radio("first");
  const selected = new Radio("selected");
  const listener = loadContentScript({ "input[name='choice']": [first, selected] });
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "radio", selector: "input[name='choice']", value: "selected" }]
  } }, null, value => { response = value; });

  assert.equal(first.checked, false);
  assert.equal(selected.checked, true);
  assert.deepEqual(first.events, []);
  assert.deepEqual(selected.events, ["input", "change"]);
  assert.equal(response.status, "Success!");
});

test("radio fields with no matching value leave every radio unchanged", () => {
  class Radio extends FakeHTMLInputElement {
    constructor(value, checked) {
      super();
      this.type = "radio";
      this.value = value;
      this.checked = checked;
      this.events = [];
    }
    dispatchEvent(event) {
      this.events.push(event.type);
    }
  }

  const first = new Radio("first", false);
  const second = new Radio("second", true);
  const listener = loadContentScript({ "#choice": [first, second] });
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "radio", selector: "#choice", value: "missing" }]
  } }, null, value => { response = value; });

  assert.equal(first.checked, false);
  assert.equal(second.checked, true);
  assert.deepEqual(first.events, []);
  assert.deepEqual(second.events, []);
  assert.match(response.status, /no radio matched value "missing"/);
});

test("radio fields report selectors that match non-radio elements", () => {
  const listener = loadContentScript({ "#choice": [{ value: "selected" }] });
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "radio", selector: "#choice", value: "selected" }]
  } }, null, value => { response = value; });

  assert.match(response.status, /not a radio input/);
});

test("mixed field types are filled in their stored ActionSet order", () => {
  class FormControl extends FakeHTMLInputElement {
    constructor(type, value = "") {
      super();
      this.type = type;
      this.value = value;
      this.checked = false;
      this.events = [];
    }
    dispatchEvent(event) {
      this.events.push(event.type);
      if (event.type === "input") executionOrder.push(this.selector);
    }
  }

  const executionOrder = [];
  const textbox1 = { value: "", selector: "#txt1" };
  const select = {
    tagName: "SELECT",
    options: [{ value: "value2", text: "Value 2" }],
    selectedIndex: -1,
    selector: "#sel1",
    dispatchEvent(event) {
      if (event.type === "input") executionOrder.push(this.selector);
    }
  };
  const toggle = new FormControl("checkbox");
  toggle.selector = "#toggle1";
  const radio = new FormControl("radio", "choice");
  radio.selector = "#radio1";
  const textbox2 = { value: "", selector: "#txt2" };
  const clickTarget = { click() { executionOrder.push("#target"); } };
  const listener = loadContentScript({
    "#txt1": [textbox1],
    "#sel1": [select],
    "#toggle1": [toggle],
    "#radio1": [radio],
    "#txt2": [textbox2],
    "#target": [clickTarget]
  }, executionOrder);

  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: { values: [
    { type: "textbox", selector: "#txt1", value: "value1" },
    { type: "select", selector: "#sel1", valueType: "value", value: "value2" },
    { type: "click", selector: "#target" },
    { type: "toggle", selector: "#toggle1", value: true },
    { type: "radio", selector: "#radio1", value: "choice" },
    { type: "textbox", selector: "#txt2", value: "value3" }
  ] } }, null, value => { response = value; });

  assert.deepEqual(executionOrder, ["#txt1", "#sel1", "#target", "#toggle1", "#radio1", "#txt2"]);
  assert.deepEqual([textbox1.value, select.selectedIndex, toggle.checked, radio.checked, textbox2.value],
    ["value1", 0, true, true, "value3"]);
  assert.equal(response.status, "Success!");
});

test("random Radio and Select actions run in ActionSet order", () => {
  const executionOrder = [];
  const focused = [];
  const select = {
    tagName: "SELECT",
    options: [{ value: "random-choice" }],
    selectedIndex: -1,
    focus() { focused.push("select"); },
    dispatchEvent(event) {
      if (event.type === "input") executionOrder.push("select");
    }
  };
  class Radio extends FakeHTMLInputElement {
    constructor() {
      super();
      this.type = "radio";
      this.name = "choice";
      this.form = {};
      this.checked = false;
    }
    dispatchEvent(event) {
      if (event.type === "input") executionOrder.push("radio");
    }
  }
  const radio = new Radio();
  radio.focus = () => focused.push("radio");
  const textbox = { value: "" };
  const listener = loadContentScript({
    "#country": [select],
    "#choice": [radio],
    "#name": [textbox]
  }, executionOrder);
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: { values: [
    { type: "select", selector: "#country", valueType: "random" },
    { type: "radio", selector: "#choice", valueType: "random" },
    { type: "textbox", selector: "#name", value: "done" }
  ] } }, null, value => { response = value; });

  assert.deepEqual(executionOrder, ["select", "radio", "#name"]);
  assert.deepEqual(focused, ["select", "radio"]);
  assert.equal(select.selectedIndex, 0);
  assert.equal(radio.checked, true);
  assert.equal(textbox.value, "done");
  assert.equal(response.status, "Success!");
});

test("editing and saving ActionSet fields preserves all supported types and legacy fields", async () => {
  const { context, state } = createPopupContext();
  const savedActionSets = new Map();
  context.DRE.ActionSetRepository = {
    async upsert(item) {
      savedActionSets.set(item.id, JSON.parse(JSON.stringify(item)));
    },
    async findById(id) {
      return savedActionSets.get(id) || null;
    }
  };
  const original = {
    id: "action-set",
    name: "Example",
    values: [
      { type: "textbox", selector: "#name", value: "Ada" },
      { type: "textbox", selector: "#city", value: "Toronto", valuesListId: "source-list" },
      { type: "click", selector: "#submit" },
      { type: "pause", duration: "125" },
      { type: "select", selector: "#country", valueType: "text", value: "Canada" },
      { type: "toggle", selector: "#enabled", value: true },
      { type: "radio", selector: "input[name='choice']", valueType: "text", value: "Selected option" },
      { type: "toggle", selector: "#archived", value: false },
      { type: "radio", selector: "#choice", value: "2" },
      { type: "select", selector: "#random-country", valueType: "random", value: "" },
      { type: "radio", selector: "#random-choice", valueType: "random", value: "" },
      { selector: "#legacy", value: "legacy value" }
    ]
  };

  await context.populateActionSetForm(original);
  const firstSave = context.readActionSetFromForm();
  const firstSaveValues = JSON.parse(JSON.stringify(firstSave.values));
  assert.deepEqual(firstSaveValues, original.values.map(field => ({
    ...field,
    type: field.type || "textbox",
    ...(field.type === "radio" && !field.valueType ? { valueType: "value" } : {})
  })));

  assert.equal(firstSaveValues[1].valuesListId, "source-list");
  assert.equal(state.fields[1].querySelector(".field-values-list").value, "source-list");
  assert.equal(firstSaveValues[1].value, "Toronto");
  assert.equal(state.fields[9].querySelector(".field-value").disabled, true);
  assert.equal(state.fields[9].querySelector(".field-value-toggle").hidden, true);
  assert.equal(state.fields[10].querySelector(".field-value").disabled, true);

  state.fields = [];
  await context.DRE.ActionSetRepository.upsert(firstSave);
  const reloadedActionSet = await context.DRE.ActionSetRepository.findById(original.id);
  await context.populateActionSetForm(reloadedActionSet);
  const secondSave = context.readActionSetFromForm();
  assert.deepEqual(JSON.parse(JSON.stringify(secondSave.values)), firstSaveValues);
});

test("legacy Textbox fields and Textbox fields with a missing source list keep their literal without a selection", async () => {
  const { context, state } = createPopupContext();
  await context.populateActionSetForm({
    values: [
      { type: "textbox", selector: "#legacy", value: "legacy value" },
      { type: "textbox", selector: "#removed", value: "saved literal", valuesListId: "removed-list" }
    ]
  });

  assert.equal(state.fields[0].querySelector(".field-values-list").value, "");
  assert.equal(state.fields[1].querySelector(".field-values-list").value, "");
  const values = JSON.parse(JSON.stringify(context.readActionSetFromForm().values));
  assert.deepEqual(values, [
    { type: "textbox", selector: "#legacy", value: "legacy value" },
    { type: "textbox", selector: "#removed", value: "saved literal" }
  ]);
});

test("pause waits in the stored action order before continuing", async () => {
  const executionOrder = [];
  const scheduled = [];
  const listener = loadContentScript({
    "#submit": [{ click() { executionOrder.push("click"); } }],
    "#name": [{ value: "" }]
  }, executionOrder, [], (callback, duration) => {
    scheduled.push({ callback, duration });
  });
  let resolveResponse;
  const responseReceived = new Promise(resolve => { resolveResponse = resolve; });
  let response;

  const channelKeptOpen = listener({ action: "FILL_STORED_DATA_BEGIN", payload: { values: [
    { type: "click", selector: "#submit" },
    { type: "pause", duration: "25" },
    { type: "textbox", selector: "#name", value: "Ada" }
  ] } }, null, value => {
    response = value;
    resolveResponse(value);
  });

  assert.equal(channelKeptOpen, true);
  assert.deepEqual(executionOrder, ["click"]);
  assert.equal(response, undefined, "response must wait until the pause and remaining actions finish");
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].duration, 25);

  scheduled[0].callback();
  const completedResponse = await responseReceived;
  assert.deepEqual(executionOrder, ["click", "#name"]);
  assert.equal(completedResponse.status, "Success!");
});

test("zero-millisecond pause is allowed and still completes asynchronously", async () => {
  const scheduled = [];
  const listener = loadContentScript({}, [], [], (callback, duration) => {
    scheduled.push({ callback, duration });
  });
  let resolveResponse;
  const responseReceived = new Promise(resolve => { resolveResponse = resolve; });

  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "pause", duration: "0" }]
  } }, null, resolveResponse);

  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].duration, 0);
  scheduled[0].callback();
  assert.equal((await responseReceived).status, "Success!");
});

test("maximum browser timeout duration is accepted", async () => {
  const scheduled = [];
  const listener = loadContentScript({}, [], [], (callback, duration) => {
    scheduled.push({ callback, duration });
  });
  let resolveResponse;
  const responseReceived = new Promise(resolve => { resolveResponse = resolve; });

  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "pause", duration: "2147483647" }]
  } }, null, resolveResponse);

  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].duration, 2147483647);
  scheduled[0].callback();
  assert.equal((await responseReceived).status, "Success!");
});

test("invalid pause durations report errors instead of succeeding immediately", () => {
  for (const duration of ["", "  ", "-1", "abc", "1.5", "2147483648", Number.MAX_SAFE_INTEGER + 1]) {
    let timerScheduled = false;
    const listener = loadContentScript({}, [], [], () => {
      timerScheduled = true;
    });
    let response;

    listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
      values: [{ type: "pause", duration }]
    } }, null, value => { response = value; });

    assert.equal(timerScheduled, false, `duration ${JSON.stringify(duration)} must not schedule a timer`);
    assert.match(response.status, /Unable to set pause duration/);
    assert.notEqual(response.status, "Success!");
  }
});

test("click actions report empty, invalid, and unmatched target selectors", () => {
  const listener = loadContentScript({}, [], [":invalid["]);
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: { values: [
    { type: "click", selector: "" },
    { type: "click", selector: ":invalid[" },
    { type: "click", selector: "#missing" }
  ] } }, null, value => { response = value; });

  assert.match(response.status, /target selector is empty/);
  assert.match(response.status, /invalid target selector ":invalid\["/);
  assert.match(response.status, /no element matched "#missing"/);
});

function createRadio(value, labels = [], checked = false) {
  return new class extends FakeHTMLInputElement {
    constructor() {
      super();
      this.tagName = "INPUT";
      this.type = "radio";
      this.value = value;
      this.labels = labels;
      this.checked = checked;
      this.events = [];
    }
    dispatchEvent(event) {
      this.events.push(event.type);
    }
  }();
}

function createLabel(text, visible = true, style = {}) {
  return {
    innerText: text,
    style,
    getClientRects() {
      return visible ? [this] : [];
    }
  };
}

test("radio Text criterion matches visible labels associated with each radio", () => {
  const first = createRadio("a", [createLabel("First choice")]);
  const selected = createRadio("b", [createLabel("Second choice", true, { display: "inline" })]);
  const hidden = createRadio("c", [createLabel("Second choice", false)]);
  const listener = loadContentScript({ "input[name='choice']": [first, selected, hidden] });
  let response;
  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "radio", selector: "input[name='choice']", valueType: "text", value: " Second   choice " }]
  } }, null, value => { response = value; });

  assert.equal(first.checked, false);
  assert.equal(selected.checked, true);
  assert.equal(hidden.checked, false);
  assert.deepEqual(selected.events, ["input", "change"]);
  assert.deepEqual(hidden.events, []);
  assert.equal(response.status, "Success!");
});

test("radio Number criterion selects a 1-based position among selector matches", () => {
  const first = createRadio("a");
  const second = createRadio("b");
  const third = createRadio("c");
  const listener = loadContentScript({ "#choices input": [first, second, third] });
  let response;

  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "radio", selector: "#choices input", valueType: "number", value: "2" }]
  } }, null, value => { response = value; });

  assert.deepEqual([first.checked, second.checked, third.checked], [false, true, false]);
  assert.deepEqual(second.events, ["input", "change"]);
  assert.equal(response.status, "Success!");
});

test("invalid radio Number criterion leaves all radios unchanged", () => {
  const first = createRadio("a");
  const second = createRadio("b", [], true);
  const listener = loadContentScript({ "#choices": [first, second] });
  let response;

  listener({ action: "FILL_STORED_DATA_BEGIN", payload: {
    values: [{ type: "radio", selector: "#choices", valueType: "number", value: "0" }]
  } }, null, value => { response = value; });

  assert.deepEqual([first.checked, second.checked], [false, true]);
  assert.deepEqual(first.events, []);
  assert.deepEqual(second.events, []);
  assert.match(response.status, /radio number "0" is outside 1-2/);
});
