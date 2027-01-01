const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const app = path.join(__dirname, "..", "src", "MyFiller.App");
const sourceScript = fs.readFileSync(path.join(app, "utils", "textbox-value-source.js"), "utf8");
const contentScript = fs.readFileSync(path.join(app, "content.js"), "utf8");
const popupScript = fs.readFileSync(path.join(app, "popup.js"), "utf8");

function loadSource() {
  const context = {};
  vm.runInNewContext(sourceScript, context);
  return context.DRE.TextboxValueSource;
}

test("integer ranges include endpoints only when reached by a positive step", () => {
  const source = loadSource();
  const range = { type: "random-integer", start: "-5", end: "4", step: "3" };
  assert.equal(source.randomRangeValue(range, () => 0), "-5");
  assert.equal(source.randomRangeValue(range, () => 0.999999), "4");
  range.end = "3";
  assert.equal(source.randomRangeValue(range, () => 0.999999), "1");
  assert.equal(source.randomRangeValue({ ...range, start: "2", end: "2" }, () => 0), "2");
});

test("decimal ranges use exact scaled integers and retain requested precision", () => {
  const source = loadSource();
  const range = { type: "random-decimal", start: "-0.03", end: "0.02", precision: "2" };
  assert.equal(source.randomRangeValue(range, () => 0), "-0.03");
  assert.equal(source.randomRangeValue(range, () => 0.51), "0.00");
  assert.equal(source.randomRangeValue(range, () => 0.9999), "0.02");
  assert.equal(source.randomRangeValue({ type: "random-decimal", start: "9007199254740993.000000000001", end: "9007199254740993.000000000002", precision: "12" }, () => 0.99), "9007199254740993.000000000002");
});

test("invalid ranges and excessively large choice counts are rejected", () => {
  const source = loadSource();
  const integer = { type: "random-integer", start: "0", end: "4", step: "1" };
  for (const range of [
    { ...integer, start: "" }, { ...integer, start: "1.5" },
    { ...integer, start: "5" }, { ...integer, step: "0" },
    { ...integer, step: "-1" }, { ...integer, end: "9007199254740991" },
    { type: "random-decimal", start: "0.001", end: "1", precision: "2" },
    { type: "random-decimal", start: "0", end: "1", precision: "" },
    { type: "random-decimal", start: "0", end: "1", precision: "13" },
    { type: "unknown" }
  ]) {
    assert.throws(() => source.validateRange(range), undefined, JSON.stringify(range));
  }
});

function loadRuntime(storage, randomValues, onFocus = () => {}) {
  let listener;
  const order = [];
  const targets = {};
  const elements = {};
  const math = Object.create(Math);
  math.random = () => randomValues.shift() ?? 0;
  const context = {
    Math: math,
    setTimeout,
    chrome: {
      storage: { local: { get: storage } },
      runtime: { onMessage: { addListener(callback) { listener = callback; } } }
    },
    $(selector) {
      const element = elements[selector] || (elements[selector] = { focus() { onFocus(selector); } });
      return {
        length: selector === "#missing" ? 0 : 1,
        val(value) {
          if (selector === "#missing") return;
          const resolved = typeof value === "function" ? value.call(element, 0, targets[selector]) : value;
          order.push([selector, resolved]);
          targets[selector] = resolved;
        }
      };
    }
  };
  vm.runInNewContext(sourceScript, context);
  vm.runInNewContext(contentScript, context);
  const run = values => new Promise(resolve => listener({ action: "FILL_STORED_DATA_BEGIN", payload: { values } }, {}, resolve));
  return { run, order, targets };
}

test("random lists are read and selected at each action, including after pauses", async () => {
  let reads = 0;
  const runtime = loadRuntime(async () => {
    reads++;
    return { "VALUES-LISTS": [{ id: "list", values: [{ value: "A" }, { value: "B" }, { value: "" }] }] };
  }, [0, 0.99]);
  const values = [
    { selector: "#fixed", value: "literal", valuesListId: "deleted" },
    { selector: "#one", valueSource: { type: "random-list", listId: "list" } },
    { type: "pause", duration: "0" },
    { selector: "#two", valueSource: { type: "random-list", listId: "list" } },
    { selector: "#last", value: "after" }
  ];
  assert.equal((await runtime.run(values)).status, "Success!");
  assert.deepEqual(runtime.order, [["#fixed", "literal"], ["#one", "A"], ["#two", ""], ["#last", "after"]]);
  assert.equal(reads, 2);
  await runtime.run([{ selector: "#one", valueSource: { type: "random-list", listId: "list" } }]);
  assert.equal(reads, 3);
});

test("dynamic textbox values focus their target after resolution and before assignment", async () => {
  const events = [];
  const runtime = loadRuntime(async () => {
    events.push("resolve");
    return { "VALUES-LISTS": [{ id: "list", values: ["chosen"] }] };
  }, [0], selector => {
    assert.equal(runtime.targets[selector], undefined);
    events.push(`focus:${selector}`);
  });
  const response = await runtime.run([
    { selector: "#dynamic", valueSource: { type: "random-list", listId: "list" } }
  ]);
  assert.equal(response.status, "Success!");
  assert.deepEqual(events, ["resolve", "focus:#dynamic"]);
  assert.deepEqual(runtime.order, [["#dynamic", "chosen"]]);
});

test("missing, empty, invalid lists and storage failures are reported without stopping later actions", async () => {
  for (const storage of [
    async () => ({ "VALUES-LISTS": [] }),
    async () => ({ "VALUES-LISTS": [{ id: "list", values: [] }] }),
    async () => ({ "VALUES-LISTS": [{ id: "list", values: [{}] }] }),
    async () => { throw new Error("storage unavailable"); }
  ]) {
    const runtime = loadRuntime(storage, [0]);
    const response = await runtime.run([
      { selector: "#bad", valueSource: { type: "random-list", listId: "list" } },
      { selector: "#good", value: "still runs" }
    ]);
    assert.match(response.status, /Unable to set textbox value/);
    assert.deepEqual(runtime.order, [["#good", "still runs"]]);
  }
});

test("range errors and unmatched dynamic targets report failure while continuing", async () => {
  const runtime = loadRuntime(async () => ({}), [0]);
  const result = await runtime.run([
    { selector: "#bad", valueSource: { type: "random-integer", start: "1", end: "2", step: "0" } },
    { selector: "#missing", valueSource: { type: "random-decimal", start: "1", end: "1", precision: "0" } },
    { selector: "#good", value: "ok" }
  ]);
  assert.match(result.status, /range step must be positive/);
  assert.match(result.status, /no matching element/);
  assert.deepEqual(runtime.order, [["#good", "ok"]]);
});

test("editor validation rejects removed and empty lists and invalid ranges", async () => {
  const context = {
    DRE: { ValuesListRepository: { async findById(id) { return id === "empty" ? { values: [] } : null; } } },
    document: {},
    $() { return { ready() {} }; }
  };
  vm.runInNewContext(sourceScript, context);
  vm.runInNewContext(popupScript, context);
  for (const source of [
    { type: "random-list", listId: "removed" },
    { type: "random-list", listId: "empty" },
    { type: "random-integer", start: "2", end: "1", step: "1" }
  ]) {
    await assert.rejects(context.validateTextboxSources([{ valueSource: source }]), /field 1/);
  }
});

test("editor saves explicit dynamic settings and keeps fixed list selections literal", () => {
  const fields = [
    { source: "manual", value: "manual", list: "old-list" },
    { source: "fixed-list", value: "snapshot", list: "names" },
    { source: "random-list", value: "ignored", list: "names" },
    { source: "random-integer", value: "", start: "-2", end: "4", step: "2" },
    { source: "random-decimal", value: "", start: "0.10", end: "0.30", precision: "2" }
  ].map(data => ({
    dataset: { fieldType: "textbox" },
    data,
    querySelector(selector) {
      return selector === ".textbox-value-source" ? { value: data.source } : null;
    }
  }));
  const context = {
    crypto: { randomUUID: () => "id" },
    document: { getElementById() { return null; } },
    $(target) {
      if (target === "#fieldsContainer") {
        return { find() { return { each(callback) { fields.forEach(field => callback.call(field)); } }; } };
      }
      if (target && target.data) {
        const values = {
          ".field-selector": "#target",
          ".field-value": target.data.value,
          ".field-values-list": target.data.list,
          ".range-start": target.data.start,
          ".range-end": target.data.end,
          ".range-step": target.data.step,
          ".range-precision": target.data.precision
        };
        return { find(selector) { return { val() { return values[selector]; } }; } };
      }
      return { ready() {}, val() { return ""; }, is() { return false; } };
    }
  };
  vm.runInNewContext(popupScript, context);
  const saved = JSON.parse(JSON.stringify(context.readActionSetFromForm().values));
  assert.deepEqual(saved, [
    { type: "textbox", selector: "#target", value: "manual" },
    { type: "textbox", selector: "#target", value: "snapshot", valuesListId: "names" },
    { type: "textbox", selector: "#target", value: "ignored", valueSource: { type: "random-list", listId: "names" } },
    { type: "textbox", selector: "#target", value: "", valueSource: { type: "random-integer", start: "-2", end: "4", step: "2" } },
    { type: "textbox", selector: "#target", value: "", valueSource: { type: "random-decimal", start: "0.10", end: "0.30", precision: "2" } }
  ]);
});

test("editing retains a deleted random-list reference and exposes it as missing", async () => {
  const options = [];
  const source = { value: "random-list" };
  const toggle = { hidden: false };
  const select = {
    value: "deleted-id",
    replaceChildren() { options.length = 0; },
    appendChild(option) { options.push(option); },
    matches() { return false; }
  };
  const field = {
    matches() { return false; },
    querySelector(selector) {
      return {
        ".field-values-list": select,
        ".textbox-value-source": source,
        ".field-value-toggle": toggle
      }[selector];
    }
  };
  const context = {
    DRE: { ValuesListRepository: { async getAll() { return []; } } },
    document: { createElement() { return {}; } },
    $() { return { ready() {} }; }
  };
  vm.runInNewContext(popupScript, context);
  await context.refreshValuesListMenu(field);
  assert.equal(select.value, "deleted-id");
  assert.equal(options[1].value, "deleted-id");
  assert.match(options[1].textContent, /Missing list/);
  assert.equal(toggle.hidden, true);
});
