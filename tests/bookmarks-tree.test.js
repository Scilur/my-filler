const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

class Element {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.textContent = "";
    this.className = "";
    this.disabled = false;
  }
  appendChild(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  focus() { this.focused = true; }
  click() { return this.listeners.click(); }
}

function createViewer(getChildren, rootId, viewerOptions = {}) {
  const treeElement = new Element("div");
  const statusElement = new Element("div");
  const titleElement = new Element("h1");
  const importButton = new Element("button");
  const document = {
    createElement: tag => new Element(tag),
    getElementById(id) {
      return {
        bookmarks: treeElement,
        "bookmarks-status": statusElement,
        "page-title": titleElement,
        "btnImportSelected": importButton
      }[id];
    }
  };
  const bookmarks = { getChildren, getTree: viewerOptions.getTree };
  if (rootId) bookmarks.ROOT_NODE_ID = rootId;
  let ready;
  let treeOptions;
  const visitedNodes = Array.from(viewerOptions.selectedIds || [], key => ({
    key,
    isSelected: () => true
  }));
  const tree = {
    $container: { addClass() {} },
    getFirstChild() { return { setActive() {} }; },
    visit(callback) { visitedNodes.forEach(callback); }
  };
  let download;
  const chrome = {
    bookmarks,
    downloads: {
      async download(options) {
        if (viewerOptions.download) return viewerOptions.download(options);
        download = options;
      }
    }
  };
  const $ = element => element === document
    ? { ready(callback) { ready = callback; } }
    : {
      fancytree(options) {
        treeOptions = options;
        options.init({}, { tree });
      }
    };
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "MyFiller.App", "bookmarks.js"), "utf8");
  vm.runInNewContext(source, { document, chrome, $ });
  return {
    treeElement,
    statusElement,
    titleElement,
    importButton,
    getDownload: () => download,
    getTreeOptions: () => treeOptions,
    ready: () => ready()
  };
}

const folder = (id, title) => ({ id, title });
const bookmark = (id, title, url) => ({ id, title, url });
const nodeKeys = nodes => Array.from(nodes, node => node.key);

test("Fancytree starts with exactly two visible levels and preserves Chrome order", async () => {
  const calls = [];
  const data = {
    root: [folder("bar", "Bar"), bookmark("root-link", "Root", "https://root.test"), folder("other", "Other")],
    bar: [bookmark("link", "<b>Title</b>", "javascript:alert(1)"), folder("nested", "Nested")],
    other: [],
    nested: [folder("deeper", "Deeper")],
    deeper: []
  };
  const viewer = createViewer(async id => { calls.push(id); return data[id]; }, "root");
  await viewer.ready();

  assert.deepEqual(calls, ["root", "bar", "other"]);
  const options = viewer.getTreeOptions();
  assert.deepEqual(Array.from(options.extensions), ["glyph"]);
  assert.equal(options.escapeTitles, true);
  assert.equal(options.autoScroll, true);
  assert.equal(options.checkbox, true);
  assert.equal(options.selectMode, 3);
  assert.equal(options.glyph.map.checkbox, "bi-square");
  assert.equal(options.glyph.map.checkboxSelected, "bi-check-square-fill");
  assert.equal(options.glyph.map.checkboxUnknown, "bi-dash-square-fill");
  assert.deepEqual(nodeKeys(options.source), ["bar", "root-link", "other"]);
  assert.equal(options.source[0].expanded, true);
  assert.deepEqual(nodeKeys(options.source[0].children), ["link", "nested"]);
  assert.equal(options.source[0].children[1].lazy, true);
  assert.equal(Object.hasOwn(options.source[0].children[1], "children"), false);
  assert.equal(options.source[2].expanded, true);
  assert.deepEqual(Array.from(options.source[2].children), []);
  assert.equal(viewer.statusElement.children.length, 0);

  const lazyData = { node: { key: "nested", isSelected: () => true } };
  options.lazyLoad({}, lazyData);
  const children = await lazyData.result;
  assert.deepEqual(calls, ["root", "bar", "other", "nested"]);
  assert.deepEqual(nodeKeys(children), ["deeper"]);
  assert.equal(children[0].lazy, true);
  assert.equal(children[0].selected, true);
  const partiallySelectedData = {
    node: { key: "nested", isSelected: () => false, _lastSelectIntent: true }
  };
  options.lazyLoad({}, partiallySelectedData);
  assert.equal((await partiallySelectedData.result)[0].selected, true);
  const deepData = { node: { key: "deeper", isSelected: () => true } };
  options.lazyLoad({}, deepData);
  assert.deepEqual(nodeKeys(await deepData.result), []);
  assert.deepEqual(calls, ["root", "bar", "other", "nested", "nested", "deeper"]);

  const classes = [];
  let active = false;
  options.init({}, {
    tree: {
      $container: { addClass(value) { classes.push(value); } },
      getFirstChild() { return { setActive() { active = true; } }; }
    }
  });
  assert.deepEqual(classes, ["fancytree-connectors"]);
  assert.equal(active, true);

  const renderedSpan = {
    children: [],
    querySelector: () => null,
    appendChild(child) { this.children.push(child); }
  };
  options.renderNode({}, { node: { data: { url: "<img src=x>" }, span: renderedSpan } });
  assert.equal(renderedSpan.children[0].textContent, "<img src=x>");
});

test("deselection of a previously selected parent clears all loaded descendants", async () => {
  const viewer = createViewer(async id => {
    if (id === "0") return [folder("bar", "Bar")];
    return [folder("deeper", "Deeper")];
  }, "0");
  await viewer.ready();
  const options = viewer.getTreeOptions();
  const selectionChanges = [];
  const selectable = id => {
    let selected = true;
    return {
      _lastSelectIntent: true,
      isSelected: () => selected,
      partsel: false,
      renderStatus() {},
      setSelected(value, options) {
        selected = value;
        selectionChanges.push([id, value, options.noEvents]);
      }
    };
  };
  const loadedChild = selectable("loaded");
  const lazyChild = selectable("lazy");
  let folderSelected = false;
  const ancestor = {
    _lastSelectIntent: true,
    partsel: true,
    isRootNode: () => false,
    isSelected: () => false,
    parent: { isRootNode: () => true }
  };
  let selectionRecalculated = false;
  const folderNode = {
    key: "work",
    _lastSelectIntent: true,
    isSelected: () => folderSelected,
    setSelected(value) { folderSelected = value; },
    partsel: false,
    renderStatus() {},
    fixSelection3FromEndNodes() { selectionRecalculated = true; },
    parent: ancestor,
    children: [loadedChild, lazyChild],
    visit(callback) {
      callback(this);
      callback(loadedChild);
      callback(lazyChild);
    }
  };

  options.select({}, { node: folderNode });
  assert.equal(folderNode._lastSelectIntent, false);
  assert.equal(loadedChild._lastSelectIntent, false);
  assert.equal(lazyChild._lastSelectIntent, false);
  assert.equal(loadedChild.isSelected(), false);
  assert.equal(lazyChild.isSelected(), false);
  assert.deepEqual(selectionChanges, [
    ["lazy", false, true],
    ["loaded", false, true]
  ]);
  assert.equal(selectionRecalculated, true);
  assert.equal(ancestor._lastSelectIntent, true);

  folderSelected = true;
  options.select({}, { node: folderNode });
  assert.equal(loadedChild.isSelected(), true);
  assert.equal(lazyChild.isSelected(), true);

  folderSelected = false;
  assert.equal(loadedChild.isSelected(), true);
  assert.equal(lazyChild.isSelected(), true);
  ancestor.partsel = false;
  options.select({}, { node: folderNode });
  assert.equal(loadedChild.isSelected(), false);
  assert.equal(lazyChild.isSelected(), false);
  assert.equal(ancestor._lastSelectIntent, false);

  const lazyData = {
    node: { key: "nested", isSelected: () => false, _lastSelectIntent: false }
  };
  options.lazyLoad({}, lazyData);
  const children = await lazyData.result;
  assert.equal(children[0].selected, false);
  const loadedLazyChildren = children.map(child => ({
    _lastSelectIntent: undefined,
    isSelected: () => child.selected,
    setSelected() {}
  }));
  const loadedLazyFolder = {
    ...lazyData.node,
    partsel: false,
    renderStatus() {},
    fixSelection3FromEndNodes() {},
    visit(callback) {
      callback(this);
      loadedLazyChildren.forEach(callback);
    }
  };
  options.loadChildren({}, {
    node: loadedLazyFolder
  });
  assert.equal(loadedLazyChildren[0]._lastSelectIntent, false);
});

test("unchecking an unopened lazy folder clears its partial checkbox state", async () => {
  const viewer = createViewer(async id => {
    if (id === "0") return [folder("top", "Top")];
    if (id === "top") return [folder("work", "WORK")];
    return [bookmark("leaf", "Leaf", "https://leaf.test")];
  }, "0");
  await viewer.ready();
  const options = viewer.getTreeOptions();
  let rendered = 0;
  let recalculated = 0;
  const workNode = {
    key: "work",
    lazy: true,
    children: undefined,
    selected: false,
    partsel: true,
    _lastSelectIntent: true,
    isSelected() { return this.selected; },
    renderStatus() { rendered++; },
    fixSelection3FromEndNodes() { recalculated++; },
    visit(callback) {
      if (this.children) callback(this);
    }
  };

  options.select({}, { node: workNode });

  assert.equal(workNode.selected, false);
  assert.equal(workNode.partsel, false);
  assert.equal(workNode._lastSelectIntent, false);
  assert.equal(rendered, 1);
  assert.equal(recalculated, 1);

  const lazyData = { node: workNode };
  options.lazyLoad({}, lazyData);
  const children = await lazyData.result;
  assert.deepEqual(nodeKeys(children), ["leaf"]);
  assert.equal(children[0].selected, false);
});

test("Import Selected downloads selected branches with unloaded descendants as full-tree JSON", async () => {
  const calls = [];
  const fullTree = [{
    id: "0",
    title: "",
    customRoot: "preserved",
    children: [
      {
        id: "bar",
        title: "Bar",
        dateAdded: 1,
        children: [
          { id: "bookmark", title: "Bookmark", url: "https://bookmark.test", custom: true },
          {
            id: "nested",
            title: "Nested",
            children: [
              { id: "deep-bookmark", title: "Deep", url: "https://deep.test", index: 0 },
              { id: "empty", title: "Empty", children: [] }
            ]
          }
        ]
      },
      { id: "other", title: "Other", children: [{ id: "other-link", title: "Ignore", url: "https://other.test" }] },
      { id: "root-link", title: "Root", url: "https://root.test" }
    ]
  }];
  let getTreeCalls = 0;
  let downloadOptions;
  const viewer = createViewer(async id => {
    calls.push(id);
    if (id === "0") return [folder("bar", "Bar"), folder("other", "Other"), bookmark("root-link", "Root", "https://root.test")];
    if (id === "bar") return [bookmark("bookmark", "Bookmark", "https://bookmark.test"), folder("nested", "Nested")];
    if (id === "other") return [];
    throw new Error(`Unexpected getChildren call: ${id}`);
  }, undefined, {
    selectedIds: ["bar"],
    async getTree() {
      getTreeCalls += 1;
      return fullTree;
    },
    async download(options) { downloadOptions = options; }
  });
  await viewer.ready();

  assert.deepEqual(calls, ["0", "bar", "other"]);
  assert.equal(getTreeCalls, 0);
  assert.equal(viewer.importButton.disabled, false);
  await viewer.importButton.click();

  assert.equal(getTreeCalls, 1);
  assert.deepEqual(calls, ["0", "bar", "other"]);
  assert.equal(downloadOptions.filename, "chrome-bookmarks.json");
  assert.match(downloadOptions.url, /^data:application\/json;charset=utf-8,/);
  const exported = JSON.parse(decodeURIComponent(downloadOptions.url.split(",")[1]));
  assert.deepEqual(exported, [{
    id: "0",
    title: "",
    customRoot: "preserved",
    children: [fullTree[0].children[0]]
  }]);
  assert.equal(exported[0].children[0].children[1].children[0].url, "https://deep.test");
  assert.deepEqual(viewer.statusElement.children, []);
});

test("Import Selected filters to a checked nested folder, including its whole subtree", async () => {
  const fullTree = [{
    id: "0",
    children: [{
      id: "bar",
      title: "Bar",
      children: [
        { id: "sibling", title: "Sibling", url: "https://sibling.test" },
        { id: "nested", title: "Nested", children: [{ id: "unloaded", title: "Unloaded", url: "https://unloaded.test" }] }
      ]
    }]
  }];
  let options;
  const viewer = createViewer(async id => id === "0"
    ? [folder("bar", "Bar")]
    : [bookmark("sibling", "Sibling", "https://sibling.test"), folder("nested", "Nested")],
  undefined, {
    selectedIds: ["nested"],
    async getTree() { return fullTree; },
    async download(value) { options = value; }
  });
  await viewer.ready();
  await viewer.importButton.click();

  assert.deepEqual(JSON.parse(decodeURIComponent(options.url.split(",")[1])), [{
    id: "0",
    children: [{
      id: "bar",
      title: "Bar",
      children: [fullTree[0].children[0].children[1]]
    }]
  }]);
});

test("Import Selected reports an empty selection and does not request the full tree", async () => {
  let getTreeCalls = 0;
  const viewer = createViewer(async id => id === "0" ? [folder("bar", "Bar")] : [], undefined, {
    async getTree() { getTreeCalls += 1; return []; }
  });
  await viewer.ready();
  await viewer.importButton.click();
  assert.equal(getTreeCalls, 0);
  assert.equal(viewer.statusElement.attributes.role, "status");
  assert.equal(viewer.statusElement.children[0].textContent, "Select at least one bookmark or folder.");
});

test("Import Selected prevents concurrent downloads and reports API failures", async () => {
  let rejectTree;
  let getTreeCalls = 0;
  const viewer = createViewer(async id => id === "0" ? [folder("bar", "Bar")] : [], undefined, {
    selectedIds: ["bar"],
    getTree() {
      getTreeCalls += 1;
      return new Promise((resolve, reject) => { rejectTree = reject; });
    }
  });
  await viewer.ready();
  const first = viewer.importButton.click();
  const second = viewer.importButton.click();
  assert.equal(getTreeCalls, 1);
  assert.equal(viewer.importButton.disabled, true);
  assert.equal(viewer.importButton.attributes["aria-busy"], "true");
  rejectTree(new Error("private browser data"));
  await Promise.all([first, second]);
  assert.equal(viewer.importButton.disabled, false);
  assert.equal(viewer.importButton.attributes["aria-busy"], undefined);
  assert.equal(viewer.statusElement.attributes.role, "alert");
  assert.match(viewer.statusElement.children[0].textContent, /Could not import selected bookmarks/);
  assert.doesNotMatch(viewer.statusElement.children[0].textContent, /private browser data/);
  assert.equal(viewer.statusElement.children[1].textContent, "Retry");
});

test("Import Selected retries failed bookmark reads without claiming a download succeeded", async () => {
  let getTreeCalls = 0;
  let downloadCalls = 0;
  const viewer = createViewer(async id => id === "0" ? [folder("bar", "Bar")] : [], undefined, {
    selectedIds: ["bar"],
    async getTree() {
      getTreeCalls += 1;
      if (getTreeCalls === 1) throw new Error("temporary API failure");
      return [{ id: "0", children: [{ id: "bar", children: [] }] }];
    },
    async download() { downloadCalls += 1; }
  });
  await viewer.ready();
  await viewer.importButton.click();
  assert.equal(viewer.statusElement.attributes.role, "alert");
  assert.equal(downloadCalls, 0);

  await viewer.statusElement.children[1].click();
  assert.equal(getTreeCalls, 2);
  assert.equal(downloadCalls, 1);
  assert.equal(viewer.statusElement.children.length, 0);
});

test("root errors are announced and can be retried without false success", async () => {
  let calls = 0;
  const viewer = createViewer(async () => {
    calls += 1;
    if (calls === 1) throw new Error("private API detail");
    return [];
  });
  await viewer.ready();
  assert.equal(viewer.statusElement.attributes.role, "alert");
  assert.equal(viewer.statusElement.children[0].textContent, "Could not load bookmarks.");
  assert.equal(viewer.statusElement.children[1].textContent, "Retry");
  await viewer.statusElement.children[1].click();
  assert.equal(calls, 2);
  assert.equal(viewer.statusElement.attributes.role, "status");
  assert.equal(viewer.statusElement.children[0].textContent, "No bookmarks.");
});

test("lazy folder errors reject and the retry action reloads only that folder", async () => {
  const calls = [];
  let fail = true;
  const viewer = createViewer(async id => {
    calls.push(id);
    if (id === "0") return [folder("bar", "Bar")];
    if (id === "bar") return [folder("nested", "Nested")];
    if (fail) throw new Error("private API detail");
    return [bookmark("child", "Child", "https://child.test")];
  });
  await viewer.ready();
  const options = viewer.getTreeOptions();
  const lazyData = { node: { key: "nested", isSelected: () => true } };
  options.lazyLoad({}, lazyData);
  await assert.rejects(lazyData.result, /private API detail/);
  assert.deepEqual(calls, ["0", "bar", "nested"]);

  let focused = false;
  let reloads = 0;
  const node = {
    title: "Nested",
    setFocus() { focused = true; },
    load(forceReload) {
      assert.equal(forceReload, true);
      reloads += 1;
    }
  };
  options.loadError({}, { node });
  assert.equal(viewer.statusElement.attributes.role, "alert");
  assert.equal(viewer.statusElement.children[0].textContent, 'Could not load "Nested".');
  await viewer.statusElement.children[1].click();
  assert.equal(focused, true);
  assert.equal(reloads, 1);
  fail = false;
  const retryData = { node: { key: "nested", isSelected: () => true } };
  options.lazyLoad({}, retryData);
  const children = await retryData.result;
  assert.deepEqual(calls, ["0", "bar", "nested", "nested"]);
  assert.deepEqual(nodeKeys(children), ["child"]);
});

test("tree page loads local Fancytree assets and applies larger rows and connector styles", () => {
  const appPath = path.join(__dirname, "..", "src", "MyFiller.App");
  const html = fs.readFileSync(path.join(appPath, "bookmarks.html"), "utf8");
  const css = fs.readFileSync(path.join(appPath, "bookmarks.css"), "utf8");
  const script = fs.readFileSync(path.join(appPath, "bookmarks.js"), "utf8");
  const fancytreeCss = fs.readFileSync(path.join(appPath, "libs", "fancytree-2.38.5", "skin-bootstrap-n", "ui.fancytree.min.css"), "utf8");
  assert.match(html, /libs\/jquery-3\.7\.1\/jquery\.min\.js/);
  assert.match(html, /libs\/fancytree-2\.38\.5\/jquery\.fancytree-all-deps\.min\.js/);
  assert.match(html, /libs\/fancytree-2\.38\.5\/modules\/jquery\.fancytree\.glyph\.js/);
  assert.match(html, /libs\/fancytree-2\.38\.5\/skin-bootstrap-n\/ui\.fancytree\.min\.css/);
  assert.match(html, /bootstrap-icons-1\.11\.3\.min\.css/);
  assert.match(html, /id="btnImportSelected"[^>]*>Import Selected<\/button>\s*<\/div>\s*<div id="bookmarks-status"/);
  assert.ok(html.indexOf("jquery-3.7.1/jquery.min.js") < html.indexOf("jquery.fancytree-all-deps.min.js"));
  assert.ok(html.indexOf("jquery.fancytree-all-deps.min.js") < html.indexOf("jquery.fancytree.glyph.js"));
  assert.ok(html.indexOf("jquery.fancytree.glyph.js") < html.indexOf("bookmarks.js"));
  assert.doesNotMatch(script, /\.html\(/);
  assert.match(css, /font-size:\s*21px/);
  assert.match(css, /padding-top:\s*3px/);
  assert.match(css, /padding-bottom:\s*3px/);
  assert.match(css, /bi-folder-fill[\s\S]*color:\s*#d99a00/);
  assert.match(css, /bi-bookmark-fill[\s\S]*color:\s*#2878b8/);
  assert.match(css, /fancytree-selected[\s\S]*background-color:\s*#cce9cc/);
  assert.match(css, /fancytree-partsel[\s\S]*background-color:\s*#cce9cc/);
  assert.match(css, /fancytree-active[\s\S]*background-color:\s*#c3daee/);
  assert.match(css, /fancytree-treefocus[\s\S]*background-color:\s*#bee3be/);
  assert.match(css, /fancytree-treefocus[\s\S]*background-color:\s*#b3d1ea/);
  assert.match(css, /fancytree-title[\s\S]*color:\s*#444/);
  assert.match(script, /const inheritSelection = data\.node\.isSelected\(\) \|\| data\.node\._lastSelectIntent === true/);
  assert.match(script, /function updateSelectionIntent/);
  assert.match(script, /function updateAncestorSelectionIntent/);
  assert.match(css, /fancytree-icon\.bi-folder-fill[\s\S]*color:\s*#d99a00/);
  assert.match(css, /fancytree-icon\.bi-bookmark-fill[\s\S]*color:\s*#2878b8/);
  assert.match(fancytreeCss, /fancytree-connectors/);
  assert.match(fancytreeCss, /vline\.gif/);
});
