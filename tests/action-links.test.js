const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const appPath = path.join(__dirname, "..", "src", "MyFiller.App");

function createPopupContext() {
  const sentMessages = [];
  const status = { text: "" };
  const document = {};
  const context = {
    URL,
    $() {
      return {
        ready() {},
        text(value) {
          status.text = value;
        }
      };
    },
    document,
    chrome: {
      tabs: {
        async query() {
          return [{ id: 17, url: "https://example.test/flow/start?step=1" }];
        },
        async sendMessage(tabId, message) {
          sentMessages.push({ tabId, message });
          return { status: "Success!" };
        }
      }
    }
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(appPath, "utils", "url-tools.js"), "utf8"),
    context
  );
  vm.runInNewContext(fs.readFileSync(path.join(appPath, "popup.js"), "utf8"), context);
  return { context, sentMessages, status };
}

test("URL selectors match case-insensitively with mode-specific URL rules", () => {
  const { context } = createPopupContext();
  const { matchesPageUrl } = context.DRE.UrlUtils;

  assert.equal(matchesPageUrl(
    "https://example.test/flow/start?step=1",
    "http://EXAMPLE.TEST/flow/start?step=1",
    "full-url"
  ), true);
  assert.equal(matchesPageUrl(
    "https://example.test/flow",
    "https://EXAMPLE.TEST/flow/child?step=2",
    "url-only"
  ), true);
  assert.equal(matchesPageUrl(
    "https://example.test/flow",
    "https://example.test/flow?step=2",
    "url-only"
  ), true);
  assert.equal(matchesPageUrl(
    "https://example.test/flow",
    "https://example.test/flowing",
    "url-only"
  ), false);
  assert.equal(matchesPageUrl(
    "https://example.test:8443/other",
    "https://EXAMPLE.TEST:8443/",
    "domain-only"
  ), true);
  assert.equal(matchesPageUrl(
    "https://example.test:8443/",
    "https://example.test/",
    "domain-only"
  ), false);
});

test("page action sets are ordered by selector and pinned sets alphabetically", () => {
  const { context } = createPopupContext();
  const actionSets = [
    { id: "domain", name: "Domain", pageUrl: "https://example.test", pageSelector: "domain-only", isPinned: true },
    { id: "url", name: "URL", pageUrl: "https://example.test/flow", pageSelector: "url-only", isPinned: true },
    { id: "full", name: "Full", pageUrl: "https://example.test/flow/start?step=1", pageSelector: "full-url", isPinned: true },
    { id: "other", name: "Other", pageUrl: "https://other.test", pageSelector: "domain-only", isPinned: false }
  ];

  assert.deepEqual(
    Array.from(context.getPageActionSets(actionSets, "https://example.test/flow/start?step=1"), item => item.id),
    ["full", "url", "domain"]
  );
  assert.deepEqual(
    Array.from(context.getPinnedActionSets(actionSets), item => item.name),
    ["Domain", "Full", "URL"]
  );
});

test("running a link sends only its selected action set to the active tab", async () => {
  const { context, sentMessages, status } = createPopupContext();
  const selectedActionSet = {
    id: "selected",
    name: "Selected",
    values: [
      { type: "textbox", selector: "#name", value: "Ada" },
      { type: "pause", duration: "50" },
      { type: "click", selector: "#continue" }
    ]
  };

  await context.runActionSet(selectedActionSet);

  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].tabId, 17);
  assert.equal(sentMessages[0].message.action, "FILL_STORED_DATA_BEGIN");
  assert.equal(sentMessages[0].message.payload.id, selectedActionSet.id);
  assert.deepEqual(
    JSON.parse(JSON.stringify(sentMessages[0].message.payload.values)),
    selectedActionSet.values
  );
  assert.equal(status.text, "Success!");
});

test("action cards have 10 px spacing and links have 20 px edge spacing", () => {
  const popupHtml = fs.readFileSync(path.join(appPath, "popup.html"), "utf8");
  const style = fs.readFileSync(path.join(appPath, "style.css"), "utf8");

  assert.match(popupHtml, /<div id="actionCards" class="action-cards">[\s\S]*id="pageActions"[\s\S]*id="pinnedActions"/);
  assert.match(style, /\.action-cards\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*row;/);
  assert.match(style, /\.action-cards\s*\{[^}]*gap:\s*10px;/);
  assert.match(style, /\.action-cards\s*>\s*\.card\s*\{[^}]*flex:\s*1 1 50%;/);
  assert.match(style, /\.action-cards\s*>\s*\.card\s*>\s*\.card-body\s*\{[^}]*padding-left:\s*20px;[^}]*padding-right:\s*20px;/);
  assert.match(style, /\.action-links\s*\{[^}]*align-items:\s*stretch;[^}]*gap:\s*4px;[^}]*margin:\s*0;/);
  assert.match(style, /\.href-button-circle-sm\.action-set-link\s*\{[^}]*width:\s*100%;[^}]*height:\s*24px;/);
  assert.match(popupHtml, /<h2 class="action-card-heading">Page Actions<\/h2>[\s\S]*<h2 class="action-card-heading">Pinned Actions<\/h2>/);
});

test("pinned action links use gray styling while page action links stay blue", () => {
  const popupScript = fs.readFileSync(path.join(appPath, "popup.js"), "utf8");
  const style = fs.readFileSync(path.join(appPath, "style.css"), "utf8");

  assert.match(popupScript, /containerId === "pinnedActions"[\s\S]*pinned-action-set-link/);
  assert.match(style, /\.pinned-action-set-link\s*\{[^}]*background-color:\s*#6c757d;[^}]*color:\s*#fff;/);
  assert.match(style, /\.pinned-action-set-link:hover\s*\{[^}]*background-color:\s*#5c636a;/);
  assert.match(style, /\.blue-circle\s*\{[^}]*background-color:\s*#17a2b8;/);
});

test("action cards are wrapped in a container that management modes can hide", () => {
  const popupHtml = fs.readFileSync(path.join(appPath, "popup.html"), "utf8");
  const popupScript = fs.readFileSync(path.join(appPath, "popup.js"), "utf8");

  assert.match(popupHtml, /<div id="actionCards" class="action-cards">/);
  assert.match(popupScript, /\$\("#actionCards"\)\.hide\(\)/);
  assert.match(popupScript, /\$\("#actionCards"\)\.show\(\)/);
});
