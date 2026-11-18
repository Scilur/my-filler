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
  }
  appendChild(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  focus() { this.focused = true; }
  click() { return this.listeners.click(); }
}

function createViewer(getChildren, rootId) {
  const treeElement = new Element("div");
  const statusElement = new Element("div");
  const titleElement = new Element("h1");
  const document = {
    createElement: tag => new Element(tag),
    getElementById(id) {
      return {
        bookmarks: treeElement,
        "bookmarks-status": statusElement,
        "page-title": titleElement
      }[id];
    }
  };
  const bookmarks = { getChildren };
  if (rootId) bookmarks.ROOT_NODE_ID = rootId;
  let ready;
  let treeOptions;
  const $ = element => element === document
    ? { ready(callback) { ready = callback; } }
    : { fancytree(options) { treeOptions = options; } };
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "MyFiller.App", "bookmarks.js"), "utf8");
  vm.runInNewContext(source, { document, chrome: { bookmarks }, $ });
  return {
    treeElement,
    statusElement,
    titleElement,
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
    nested: [folder("deeper", "Deeper")]
  };
  const viewer = createViewer(async id => { calls.push(id); return data[id]; }, "root");
  await viewer.ready();

  assert.deepEqual(calls, ["root", "bar", "other"]);
  const options = viewer.getTreeOptions();
  assert.deepEqual(Array.from(options.extensions), ["glyph"]);
  assert.equal(options.escapeTitles, true);
  assert.equal(options.autoScroll, true);
  assert.deepEqual(nodeKeys(options.source), ["bar", "root-link", "other"]);
  assert.equal(options.source[0].expanded, true);
  assert.deepEqual(nodeKeys(options.source[0].children), ["link", "nested"]);
  assert.equal(options.source[0].children[1].lazy, true);
  assert.equal(Object.hasOwn(options.source[0].children[1], "children"), false);
  assert.equal(options.source[2].expanded, true);
  assert.deepEqual(Array.from(options.source[2].children), []);
  assert.equal(viewer.statusElement.children.length, 0);

  const lazyData = { node: { key: "nested" } };
  options.lazyLoad({}, lazyData);
  const children = await lazyData.result;
  assert.deepEqual(calls, ["root", "bar", "other", "nested"]);
  assert.deepEqual(nodeKeys(children), ["deeper"]);
  assert.equal(children[0].lazy, true);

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
  const lazyData = { node: { key: "nested" } };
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
  const retryData = { node: { key: "nested" } };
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
  assert.ok(html.indexOf("jquery-3.7.1/jquery.min.js") < html.indexOf("jquery.fancytree-all-deps.min.js"));
  assert.ok(html.indexOf("jquery.fancytree-all-deps.min.js") < html.indexOf("jquery.fancytree.glyph.js"));
  assert.ok(html.indexOf("jquery.fancytree.glyph.js") < html.indexOf("bookmarks.js"));
  assert.doesNotMatch(script, /\.html\(/);
  assert.match(css, /font-size:\s*21px/);
  assert.match(css, /padding-top:\s*3px/);
  assert.match(css, /padding-bottom:\s*3px/);
  assert.match(fancytreeCss, /fancytree-connectors/);
  assert.match(fancytreeCss, /vline\.gif/);
});
