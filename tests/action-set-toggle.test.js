const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appPath = path.join(__dirname, "..", "src", "MyFiller.App");
class FakeHTMLInputElement {}

function loadContentScript(targetsBySelector) {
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
    $(selector) {
      const targets = targetsBySelector[selector] || [];
      return {
        length: targets.length,
        each(callback) {
          targets.forEach(target => callback.call(target));
        },
        val(value) {
          targets.forEach(target => { target.value = value; });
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
      ".field-selector": { value: "" },
      ".field-value": { value: "" },
      ".field-value-type": { value: "" }
    };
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
    toggleFieldTemplate: "toggle"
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

test("editing and saving toggle fields preserves checked and unchecked values and legacy fields", () => {
  const { context, state } = createPopupContext();
  const original = {
    id: "action-set",
    name: "Example",
    values: [
      { type: "toggle", selector: "#enabled", value: true },
      { type: "toggle", selector: "#archived", value: false },
      { type: "select", selector: "#country", valueType: "text", value: "Canada" },
      { selector: "#name", value: "Ada" }
    ]
  };

  context.populateActionSetForm(original);
  const firstSave = context.readActionSetFromForm();
  const firstSaveValues = JSON.parse(JSON.stringify(firstSave.values));
  assert.deepEqual(firstSaveValues, original.values.map((field, index) => ({
    ...field,
    type: field.type || (index === 3 ? "textbox" : field.type)
  })));

  state.fields = [];
  context.populateActionSetForm(firstSave);
  const secondSave = context.readActionSetFromForm();
  assert.deepEqual(JSON.parse(JSON.stringify(secondSave.values)), firstSaveValues);
});
