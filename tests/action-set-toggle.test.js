const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appPath = path.join(__dirname, "..", "src", "MyFiller.App");
class FakeHTMLInputElement {}

function loadContentScript(targetsBySelector, executionOrder = [], invalidSelectors = []) {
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
          targets.forEach(target => {
            executionOrder.push(selector);
            target.value = value;
          });
        }
      };
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "content.js"), "utf8"), context);
  return messageListener;
}

function createPopupContext() {
  const state = {
    id: "",
    name: "",
    isPinned: false,
    fields: []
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
      ".field-value-type": { value: "" }
    };
    if (type === "click") {
      delete controls[".field-value"];
    }
    return {
      dataset: { fieldType: type },
      querySelector(selector) {
        return controls[selector];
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
  }

  const templateTypes = {
    fieldTemplate: "textbox",
    selectFieldTemplate: "select",
    toggleFieldTemplate: "toggle",
    radioFieldTemplate: "radio",
    clickFieldTemplate: "click"
  };
  const document = {
    getElementById(id) {
      if (id === "urlPathControl") {
        return { getVal: () => ({ urlPartType: "full-url", url: "https://example.test" }), setVal() {} };
      }
      if (id === "fieldsContainer") {
        return {
          appendChild(field) {
            state.fields.push(field);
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
      prop(name, value) {
        if (name === "checked") state.isPinned = value;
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

  const context = { $, document, crypto: { randomUUID: () => "new-id" } };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "popup.js"), "utf8"), context);
  return { context, state };
}

test("field templates show an accessible icon for each supported type", () => {
  const popupHtml = fs.readFileSync(path.join(appPath, "popup.html"), "utf8");
  const templates = {
    fieldTemplate: ["textbox", "Text field", "input-cursor-text"],
    selectFieldTemplate: ["select", "Select field", "menu-button-wide"],
    toggleFieldTemplate: ["toggle", "Checkbox field", "toggle-on"],
    radioFieldTemplate: ["radio", "Radio field", "ui-radios"],
    clickFieldTemplate: ["click", "Click action", "cursor-fill"]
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
  }

  assert.match(popupHtml, /id="btnAddClick"[^>]*class="[^"]*darker-green-circle[^"]*"[^>]*>Add Click<\/a>/);
  const clickTemplate = popupHtml.match(/<div id="clickFieldTemplate" hidden>\s*<div class="frm-field click-field" data-field-type="click">([\s\S]*?)<\/div>\s*<\/div>/);
  assert.ok(clickTemplate, "expected a click action template");
  assert.equal((clickTemplate[1].match(/class="field-selector/g) || []).length, 1);
  assert.doesNotMatch(clickTemplate[1], /class="field-value/);
});

test("ActionSet field numbers follow the current DOM order", () => {
  const { context, state } = createPopupContext();
  context.addActionSetField({ type: "textbox" });
  context.addActionSetField({ type: "select" });
  context.addActionSetField({ type: "toggle" });
  context.addActionSetField({ type: "click", selector: "#target" });

  assert.deepEqual(state.fields.map(field => field.querySelector(".field-order").textContent), ["1.", "2.", "3.", "4."]);
  assert.equal(state.fields[3].dataset.fieldType, "click");
  assert.equal(state.fields[3].querySelector(".field-selector").value, "#target");

  state.fields.splice(1, 1);
  context.updateActionSetFieldNumbers();
  assert.deepEqual(state.fields.map(field => field.querySelector(".field-order").textContent), ["1.", "2.", "3."]);
  assert.deepEqual(state.fields.map(field => field.querySelector(".field-order")["aria-label"]), ["Field 1", "Field 2", "Field 3"]);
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

test("editing and saving ActionSet fields preserves all supported types and legacy fields", () => {
  const { context, state } = createPopupContext();
  const original = {
    id: "action-set",
    name: "Example",
    values: [
      { type: "textbox", selector: "#name", value: "Ada" },
      { type: "click", selector: "#submit" },
      { type: "select", selector: "#country", valueType: "text", value: "Canada" },
      { type: "toggle", selector: "#enabled", value: true },
      { type: "radio", selector: "input[name='choice']", valueType: "text", value: "Selected option" },
      { type: "toggle", selector: "#archived", value: false },
      { type: "radio", selector: "#choice", value: "2" },
      { selector: "#legacy", value: "legacy value" }
    ]
  };

  context.populateActionSetForm(original);
  const firstSave = context.readActionSetFromForm();
  const firstSaveValues = JSON.parse(JSON.stringify(firstSave.values));
  assert.deepEqual(firstSaveValues, original.values.map(field => ({
    ...field,
    type: field.type || "textbox",
    ...(field.type === "radio" && !field.valueType ? { valueType: "value" } : {})
  })));

  state.fields = [];
  context.populateActionSetForm(firstSave);
  const secondSave = context.readActionSetFromForm();
  assert.deepEqual(JSON.parse(JSON.stringify(secondSave.values)), firstSaveValues);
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
