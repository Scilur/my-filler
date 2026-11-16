const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appPath = path.join(__dirname, "..", "src", "MyFiller.App");
const repositoryPath = path.join(appPath, "modules", "values-list-repository.js");

function createRepository(storage) {
  let nextId = 0;
  const context = {
    chrome: {
      storage: {
        local: {
          async get(keys) {
            return { [keys[0]]: storage[keys[0]] };
          },
          async set(values) {
            Object.assign(storage, values);
          }
        }
      }
    },
    crypto: { randomUUID: () => `generated-${++nextId}` }
  };
  vm.runInNewContext(fs.readFileSync(repositoryPath, "utf8"), context);
  return context.DRE.ValuesListRepository;
}

function createPopupContext(valuesListRepository, document = {}) {
  const context = {
    DRE: { ValuesListRepository: valuesListRepository },
    crypto: { randomUUID: () => "generated-value-id" },
    document: {
      createElement(tagName) {
        return {
          tagName,
          className: "",
          value: "",
          textContent: "",
          dataset: {},
          setAttribute() {},
          addEventListener(eventName, callback) {
            this[eventName] = callback;
          }
        };
      },
      querySelectorAll() { return []; },
      ...document
    },
    window: { confirm: () => true },
    $() { return { ready() {} }; }
  };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "popup.js"), "utf8"), context);
  return context;
}

test("values-list repository persists CRUD and preserves empty and duplicate values", async () => {
  const storage = {};
  const repository = createRepository(storage);
  const list = repository.getNew();
  list.name = "First Names";
  list.values = [
    { id: "entry-1", value: "Ada" },
    { id: "entry-2", value: "" },
    { id: "entry-3", value: "Ada" }
  ];
  await repository.upsert(list);

  const restartedRepository = createRepository(storage);
  const loaded = await restartedRepository.findById(list.id);
  assert.equal(loaded.name, "First Names");
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.values)), list.values);

  loaded.name = "Given Names";
  loaded.values[1].value = "Grace";
  await restartedRepository.upsert(loaded);
  assert.equal((await restartedRepository.getAll()).length, 1);
  assert.equal((await restartedRepository.findById(list.id)).name, "Given Names");
  assert.deepEqual(
    JSON.parse(JSON.stringify((await restartedRepository.findById(list.id)).values.map(item => item.value))),
    ["Ada", "Grace", "Ada"]
  );

  await restartedRepository.remove(list.id);
  assert.equal(await restartedRepository.findById(list.id), null);
  assert.deepEqual(JSON.parse(JSON.stringify(await restartedRepository.getAll())), []);
});

test("values-list management UI offers Name and Actions columns and an editor below the list", () => {
  const html = fs.readFileSync(path.join(appPath, "popup.html"), "utf8");
  const style = fs.readFileSync(path.join(appPath, "style.css"), "utf8");
  assert.match(html, /id="btnManageValuesLists"/);
  assert.match(html, /id="tableValuesLists"/);
  assert.match(html, /id="btnAddValuesList"[^>]*>Add Values List<\/a>/);
  assert.match(style, /#btnAddValuesList\s*\{\s*width:\s*130px;\s*white-space:\s*nowrap;/);
  assert.match(html, /id="tableListValues"/);
  assert.match(html, /id="btnAddListValue"/);
  assert.match(html, /id="btnSaveValuesList"/);
});

test("values-list menu refreshes names and clears a removed selection", async () => {
  let lists = [
    { id: "first", name: "First Names", values: [] },
    { id: "cities", name: "Cities", values: [] }
  ];
  const repository = { async getAll() { return lists; } };
  function makeMenu(initialId) {
    const options = [];
    const toggle = { hidden: true };
    const select = {
      value: initialId,
      options,
      replaceChildren() { options.length = 0; },
      appendChild(option) { options.push(option); },
      matches() { return true; },
      querySelector() { return toggle; }
    };
    return { select, toggle };
  }
  const menu = makeMenu("cities");
  const document = {
    querySelectorAll() { return [menu.select]; },
    createElement(tagName) {
      return { tagName, value: "", textContent: "" };
    }
  };
  const context = createPopupContext(repository, document);

  await context.refreshValuesListMenu();
  assert.deepEqual(menu.select.options.map(option => option.textContent), [
    "No values list",
    "First Names",
    "Cities"
  ]);
  assert.equal(menu.select.value, "cities");
  assert.equal(menu.toggle.hidden, false);

  lists = [];
  await context.refreshValuesListMenu();
  assert.deepEqual(menu.select.options.map(option => option.textContent), ["No values lists available"]);
  assert.equal(menu.select.value, "");
  assert.equal(menu.toggle.hidden, true);
});

test("Textbox picker uses only the selected list, preserves duplicates/empty items, and writes a literal", async () => {
  const list = {
    id: "names",
    name: "Names",
    values: [
      { id: "one", value: "Ada" },
      { id: "empty", value: "" },
      { id: "two", value: "Ada" }
    ]
  };
  const repository = {
    async findById(id) { return id === list.id ? list : null; }
  };
  const displayed = [];
  const optionsList = {
    replaceChildren(message) {
      displayed.length = 0;
      displayed.push(message);
    },
    appendChild(option) { displayed.push(option); }
  };
  Object.defineProperty(optionsList, "textContent", {
    set(value) {
      if (value === "") displayed.length = 0;
    }
  });
  const input = { value: "typed manually" };
  const listSelect = { value: "names" };
  const field = {
    dataset: { fieldType: "textbox" },
    querySelector(selector) {
      if (selector === ".field-values-list") return listSelect;
      if (selector === ".field-value") return input;
      if (selector === ".field-selector") return { value: "#name" };
      if (selector === ".field-value-type") return { value: "value" };
    },
    closest() { return this; }
  };
  const icon = { classList: { replace() {} } };
  const toggle = { setAttribute() {}, querySelector: () => icon };
  const valueControl = {
    isOpen: false,
    classList: {
      contains(name) { return name === "is-open" && valueControl.isOpen; },
      add() { valueControl.isOpen = true; },
      remove() { valueControl.isOpen = false; }
    },
    closest() { return field; },
    querySelector(selector) {
      if (selector === ".field-value-options") return optionsList;
      if (selector === ".field-value-toggle") return toggle;
      if (selector === ".field-value") return input;
    }
  };
  field.querySelector = selector => {
    if (selector === ".field-value-control") return valueControl;
    if (selector === ".field-values-list") return listSelect;
    if (selector === ".field-selector") return { value: "#name" };
    if (selector === ".field-value-type") return { value: "value" };
  };

  const context = createPopupContext(repository, {
    querySelectorAll() { return []; }
  });
  await context.toggleFieldValueOptions(valueControl);

  assert.deepEqual(displayed.map(option => option.textContent), ["Ada", "", "Ada"]);
  displayed[2].click();
  assert.equal(input.value, "Ada");
  assert.equal(valueControl.isOpen, false);

  input.value = "manual entry";
  const setFields = {
    find(selector) {
      const values = {
        ".field-selector": "#name",
        ".field-value": input.value,
        ".field-values-list": listSelect.value
      };
      return { val: () => values[selector] };
    }
  };
  const $ = selector => {
    if (selector === "#fieldsContainer") {
      return {
        find() {
          return {
            each(callback) { callback.call(field); }
          };
        }
      };
    }
    if (selector === field) return setFields;
    return {
      val() { return ""; },
      is() { return false; }
    };
  };
  context.$ = $;
  context.document.getElementById = id => id === "urlPathControl"
    ? { getVal: () => ({ urlPartType: "full-url", url: "" }) }
    : null;
  const actionSet = JSON.parse(JSON.stringify(context.readActionSetFromForm()));
  assert.deepEqual(actionSet.values, [{
    type: "textbox",
    selector: "#name",
    value: "manual entry",
    valuesListId: "names"
  }]);

  listSelect.value = "";
  const manualOnlyActionSet = JSON.parse(JSON.stringify(context.readActionSetFromForm()));
  assert.deepEqual(manualOnlyActionSet.values, [
    { type: "textbox", selector: "#name", value: "manual entry" }
  ]);
  assert.equal(Object.hasOwn(manualOnlyActionSet.values[0], "valuesListId"), false);
});

test("values-list editor can edit, add, and delete individual entries without collapsing duplicates", async () => {
  const context = createPopupContext({});
  const draft = {
    id: "names",
    name: "Names",
    values: [
      { id: "first", value: "Ada" },
      { id: "second", value: "Ada" }
    ]
  };
  context.testDraft = draft;
  context.testListTable = {
    async setData(values) { this.data = values; }
  };
  vm.runInContext("valuesListDraft = testDraft; tableListValues = testListTable", context);
  const clickAction = action => ({
    target: {
      closest() {
        return {
          classList: {
            contains(name) { return name === action; }
          }
        };
      }
    }
  });
  const makeCell = (entry, input) => ({
    getRow: () => ({
      getData: () => entry,
      getElement: () => ({ querySelector: () => input })
    })
  });

  await context.listValueCellClick(
    clickAction("btn-edit-list-value"),
    makeCell(draft.values[0])
  );
  assert.equal(vm.runInContext("editingListValueId", context), "first");

  await context.listValueCellClick(
    clickAction("btn-save-list-value"),
    makeCell(draft.values[0], { value: "Grace" })
  );
  assert.equal(draft.values[0].value, "Grace");
  assert.equal(draft.values[1].value, "Ada");

  await context.listValueCellClick(
    clickAction("btn-delete-list-value"),
    makeCell(draft.values[0])
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(draft.values)),
    [{ id: "second", value: "Ada" }]
  );
  context.$ = () => ({ val() {}, hide() {}, show() {} });
  await context.addListValue("");
  assert.deepEqual(
    JSON.parse(JSON.stringify(draft.values.map(item => item.value))),
    ["Ada", ""]
  );
});

test("canceling a values-list removal confirmation leaves the repository unchanged", async () => {
  let removeCount = 0;
  const context = createPopupContext({
    async remove() { removeCount += 1; }
  });
  context.window.confirm = () => false;
  const button = {
    classList: {
      contains(name) { return name === "btn-remove-values-list"; }
    }
  };
  await context.valuesListCellClick(
    { target: { closest: () => button } },
    { getRow: () => ({ getData: () => ({ data: { id: "names", name: "Names" } }) }) }
  );
  assert.equal(removeCount, 0);
});
