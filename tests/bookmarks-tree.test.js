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
    this.open = false;
  }
  appendChild(child) { this.children.push(child); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  focus() { this.focused = true; }
  toggle(open) { this.open = open; this.listeners.toggle(); }
  click() { this.listeners.click(); }
}

function setup(getChildren, rootId) {
  const container = new Element("div");
  const title = new Element("h1");
  const document = {
    createElement: tag => new Element(tag),
    getElementById: id => id === "bookmarks" ? container : title
  };
  const bookmarks = { getChildren };
  if (rootId) bookmarks.ROOT_NODE_ID = rootId;
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "MyFiller.App", "bookmarks.js"), "utf8");
  vm.runInNewContext(source, { document, chrome: { bookmarks } });
  return { container, title };
}

const settle = () => new Promise(resolve => setImmediate(resolve));
const folder = (id, title) => ({ id, title });
const bookmark = (id, title, url) => ({ id, title, url });
const detailsAt = (list, index) => list.children[index].children[0];
const contents = details => details.children[1];

test("loads only two visible levels, then only the opened folder, retaining order and node types", async () => {
  const calls = [];
  const data = {
    "0": [folder("a", "Bar"), bookmark("root-link", "Root", "https://root.test"), folder("b", "Other")],
    a: [bookmark("link", "<b>Title</b>", "javascript:alert(1)"), folder("nested", "Nested"), folder("empty", "Empty")],
    b: [],
    nested: [folder("deeper", "Deeper"), bookmark("child", "Child", "https://child.test")],
    empty: []
  };
  const { container } = setup(async id => { calls.push(id); return data[id]; });
  await settle();
  assert.deepEqual(calls, ["0", "a", "b"]);
  const root = container.children[0];
  const bar = detailsAt(root, 0);
  assert.equal(bar.tagName, "details");
  assert.equal(bar.open, true);
  assert.equal(root.children[1].children[0].textContent, "Root");
  const other = detailsAt(root, 2);
  assert.equal(other.open, true);
  assert.equal(contents(other).children[0].textContent, "Empty folder.");
  const list = contents(bar).children[0];
  assert.equal(list.children[0].children[0].textContent, "<b>Title</b>");
  assert.equal(list.children[0].children[1].textContent, "javascript:alert(1)");
  const nested = detailsAt(list, 1);
  const empty = detailsAt(list, 2);
  assert.equal(nested.open, false);
  assert.equal(empty.open, false);
  nested.toggle(true);
  await settle();
  assert.deepEqual(calls, ["0", "a", "b", "nested"]);
  assert.equal(detailsAt(contents(nested).children[0], 0).open, false);
  nested.toggle(false);
  nested.toggle(true);
  await settle();
  assert.deepEqual(calls, ["0", "a", "b", "nested"]);
  empty.toggle(true);
  await settle();
  assert.deepEqual(calls, ["0", "a", "b", "nested", "empty"]);
  assert.equal(contents(empty).children[0].textContent, "Empty folder.");
  empty.toggle(false);
  empty.toggle(true);
  assert.equal(calls.length, 5);
});

test("deduplicates in-flight requests across rapid toggles", async () => {
  const calls = [];
  let resolveNested;
  const { container } = setup(id => {
    calls.push(id);
    if (id === "0") return Promise.resolve([folder("a", "Bar")]);
    if (id === "a") return Promise.resolve([folder("nested", "Nested")]);
    return new Promise(resolve => { resolveNested = resolve; });
  });
  await settle();
  const nested = detailsAt(contents(detailsAt(container.children[0], 0)).children[0], 0);
  nested.toggle(true);
  nested.toggle(false);
  nested.toggle(true);
  assert.deepEqual(calls, ["0", "a", "nested"]);
  resolveNested([bookmark("link", "One", "https://example.test")]);
  await settle();
  assert.equal(contents(nested).children[0].children.length, 1);
});

test("root and folder errors remain visible and retry without loading other descendants", async () => {
  const calls = [];
  let rootFails = true;
  let folderFails = true;
  const { container, title } = setup(async id => {
    calls.push(id);
    if (id === "root" && rootFails) throw new Error("private data");
    if (id === "root") return [folder("a", "Bar")];
    if (folderFails) throw new Error("private data");
    return [folder("nested", "Nested")];
  }, "root");
  await settle();
  assert.equal(container.children[0].attributes.role, "alert");
  assert.equal(container.children[0].textContent, "Could not load bookmarks.");
  rootFails = false;
  container.children[1].click();
  assert.equal(title.focused, true);
  await settle();
  const bar = detailsAt(container.children[0], 0);
  assert.equal(contents(bar).children[0].attributes.role, "alert");
  assert.equal(contents(bar).children[0].textContent, "Could not load this folder.");
  bar.toggle(true);
  await settle();
  assert.deepEqual(calls, ["root", "root", "a"]);
  folderFails = false;
  contents(bar).children[1].click();
  assert.equal(bar.children[0].focused, true);
  await settle();
  assert.deepEqual(calls, ["root", "root", "a", "a"]);
  assert.equal(detailsAt(contents(bar).children[0], 0).open, false);
});
