const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appPath = path.join(__dirname, "..", "src", "MyFiller.App");

async function createPopup(bookmarks, downloads, tabs = {}) {
  const handlers = {};
  const messages = {};
  let ready;
  const context = {
    chrome: { bookmarks, downloads, tabs, runtime: { getURL: value => `chrome-extension://test/${value}` } },
    document: {},
    $(selector) {
      if (selector === context.document) {
        return { ready(callback) { ready = callback; } };
      }
      return {
        0: { onClick() {} },
        on(event, callback) { handlers[`${selector}:${event}`] = callback; },
        hide() {},
        text(value) { messages[selector] = value; }
      };
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "popup.js"), "utf8"), context);
  await ready();
  return { handlers, messages };
}

test("Get All Bookmarks downloads the complete API tree as UTF-8 JSON", async () => {
  const tree = [
    { id: "0", title: "", children: [
      { id: "1", title: "Папка", dateAdded: 123, children: [
        { id: "2", title: "Nested", customField: { keep: true }, children: [
          { id: "3", title: "Example", url: "https://example.com/?a=1&b=2", index: 0 },
          { id: "4", title: "Empty", children: [] }
        ] }
      ] }
    ] },
    { id: "other", title: "Other root", children: [] }
  ];
  let options;
  let prevented = false;
  const popup = await createPopup(
    { async getTree() { return tree; } },
    { async download(value) { options = value; return 42; } }
  );
  await popup.handlers["#btnGetBookmarks:click"]({ preventDefault() { prevented = true; } });

  assert.equal(prevented, true);
  assert.equal(options.filename, "chrome-bookmarks.json");
  assert.match(options.url, /^data:application\/json;charset=utf-8,/);
  assert.deepEqual(JSON.parse(decodeURIComponent(options.url.split(",")[1])), tree);
  assert.equal(popup.messages["#bookmarksExportError"], "");
});

test("API failures show an error without starting a download", async () => {
  let downloadCalled = false;
  const popup = await createPopup(
    { async getTree() { throw new Error("Bookmarks unavailable"); } },
    { async download() { downloadCalled = true; } }
  );
  await popup.handlers["#btnGetBookmarks:click"]({ preventDefault() {} });
  assert.equal(downloadCalled, false);
  assert.match(popup.messages["#bookmarksExportError"], /Could not export/);
});

test("download failures show an error, and a later attempt clears it", async () => {
  let fail = true;
  const popup = await createPopup(
    { async getTree() { return []; } },
    { async download() { if (fail) throw new Error("Download failed"); } }
  );
  await popup.handlers["#btnGetBookmarks:click"]({ preventDefault() {} });
  assert.match(popup.messages["#bookmarksExportError"], /Could not export/);
  fail = false;
  await popup.handlers["#btnGetBookmarks:click"]({ preventDefault() {} });
  assert.equal(popup.messages["#bookmarksExportError"], "");
});

test("Import Bookmarks opens the extension viewer in a new tab", async () => {
  let options;
  let prevented = false;
  const popup = await createPopup({}, {}, { create(value) { options = value; } });
  popup.handlers["#btnImportBookmarks:click"]({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(options.url, "chrome-extension://test/bookmarks.html");
});

test("bookmark controls precede Demo and permissions are declared", () => {
  const html = fs.readFileSync(path.join(appPath, "popup.html"), "utf8");
  const manifest = JSON.parse(fs.readFileSync(path.join(appPath, "manifest.json"), "utf8"));
  assert.match(html, /id="btnImportBookmarks"[^>]*>Import Bookmarks<\/a>\s*<a[^>]*id="btnGetBookmarks"[^>]*>Get All Bookmarks<\/a>\s*<a[^>]*id="btnDemo"/);
  assert.match(html, /id="bookmarksExportError" role="alert"/);
  assert.ok(manifest.permissions.includes("bookmarks"));
  assert.ok(manifest.permissions.includes("downloads"));
});
