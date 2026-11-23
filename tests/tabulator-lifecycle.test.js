const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const popupPath = path.join(__dirname, "..", "src", "MyFiller.App", "popup.js");

function createPopupHarness() {
  const visibility = {
    "#divManageActionSets": false,
    "#divManageValuesLists": false,
    "#actionCards": true
  };
  const instances = [];
  let actionSets = [{ id: "set-1", name: "Initial action set" }];
  let valuesLists = [{ id: "list-1", name: "Initial values list" }];

  class FakeTabulator {
    constructor(selector, options) {
      this.selector = selector;
      this.data = options.data;
      this.dataSetCount = 0;
      this.redrawCount = 0;
      this.destroyCount = 0;
      const parent = selector === "#tableAll"
        ? "#divManageActionSets"
        : "#divManageValuesLists";
      this.visibleAtCreation = visibility[parent];
      this.redrawnWhileVisible = [];
      instances.push(this);
    }

    async setData(data) {
      await Promise.resolve();
      this.data = data;
      this.dataSetCount += 1;
    }

    redraw(force) {
      this.redrawCount += 1;
      const parent = this.selector === "#tableAll"
        ? "#divManageActionSets"
        : "#divManageValuesLists";
      this.redrawnWhileVisible.push({ force, visible: visibility[parent] });
    }

    destroy() {
      this.destroyCount += 1;
    }
  }

  const document = { querySelectorAll: () => [] };
  function $(selector) {
    if (selector === document) {
      return { ready() {} };
    }
    return {
      show() { visibility[selector] = true; },
      hide() { visibility[selector] = false; }
    };
  }

  const context = {
    $,
    document,
    Tabulator: FakeTabulator,
    DRE: {
      ActionSetRepository: { async getAll() { return actionSets; } },
      ValuesListRepository: { async getAll() { return valuesLists; } }
    }
  };
  vm.runInNewContext(fs.readFileSync(popupPath, "utf8"), context);

  return {
    context,
    instances,
    visibility,
    setActionSets(items) { actionSets = items; },
    setValuesLists(items) { valuesLists = items; }
  };
}

test("management grids survive switching and Close/reopen with current data and one visible instance", async () => {
  const { context, instances, visibility, setActionSets, setValuesLists } = createPopupHarness();

  await context.showManageActionSets();
  assert.equal(visibility["#actionCards"], false);
  const actionGrid = instances.find(grid => grid.selector === "#tableAll");
  assert.ok(actionGrid);
  assert.equal(actionGrid.visibleAtCreation, true);
  assert.deepEqual(actionGrid.data.map(row => row.name), ["Initial action set"]);

  await context.hideManageActionSets();
  await context.showManageValuesLists();
  assert.equal(visibility["#actionCards"], false);
  const valuesGrid = instances.find(grid => grid.selector === "#tableValuesLists");
  assert.ok(valuesGrid);
  assert.equal(valuesGrid.visibleAtCreation, true);
  assert.deepEqual(valuesGrid.data.map(row => row.name), ["Initial values list"]);

  setActionSets([{ id: "set-2", name: "Updated action set" }]);
  await context.hideManageValuesLists();
  await context.showManageActionSets();
  assert.equal(visibility["#actionCards"], false);
  assert.deepEqual(actionGrid.data.map(row => row.name), ["Updated action set"]);
  assert.equal(actionGrid.destroyCount, 0);

  setValuesLists([{ id: "list-2", name: "Updated values list" }]);
  await context.hideManageActionSets();
  await context.showManageValuesLists();
  assert.deepEqual(valuesGrid.data.map(row => row.name), ["Updated values list"]);
  assert.equal(valuesGrid.destroyCount, 0);

  setActionSets([{ id: "set-3", name: "Reopened action set" }]);
  await context.hideManageValuesLists();
  await context.showManageActionSets();
  assert.deepEqual(actionGrid.data.map(row => row.name), ["Reopened action set"]);
  await context.hideManageActionSets();
  assert.equal(visibility["#actionCards"], true);
  await context.showManageActionSets();
  assert.deepEqual(actionGrid.data.map(row => row.name), ["Reopened action set"]);

  setValuesLists([{ id: "list-3", name: "Reopened values list" }]);
  await context.hideManageActionSets();
  await context.showManageValuesLists();
  await context.hideManageValuesLists();
  assert.equal(visibility["#actionCards"], true);
  await context.showManageValuesLists();
  assert.deepEqual(valuesGrid.data.map(row => row.name), ["Reopened values list"]);

  assert.equal(instances.filter(grid => grid.selector === "#tableAll").length, 1);
  assert.equal(instances.filter(grid => grid.selector === "#tableValuesLists").length, 1);
  assert.ok(actionGrid.redrawnWhileVisible.every(result => result.force && result.visible));
  assert.ok(valuesGrid.redrawnWhileVisible.every(result => result.force && result.visible));
  assert.equal(visibility["#divManageActionSets"], false);
  assert.equal(visibility["#divManageValuesLists"], true);
});
