"use strict";

const bookmarksContainer = document.getElementById("bookmarks");
const bookmarksStatus = document.getElementById("bookmarks-status");
let rootLoading = false;

function showStatus(message, role, retry) {
  bookmarksStatus.replaceChildren();
  bookmarksStatus.setAttribute("role", role);
  const text = document.createElement("span");
  text.textContent = message;
  bookmarksStatus.appendChild(text);
  if (retry) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-sm btn-outline-secondary retry";
    button.textContent = "Retry";
    button.addEventListener("click", retry);
    bookmarksStatus.appendChild(button);
  }
}

function clearStatus() {
  bookmarksStatus.replaceChildren();
  bookmarksStatus.removeAttribute("role");
}

function toTreeNode(bookmark) {
  const isFolder = bookmark.url === undefined;
  const node = {
    key: bookmark.id,
    title: bookmark.title || (isFolder ? "(Untitled folder)" : "(Untitled bookmark)"),
    folder: isFolder
  };
  if (isFolder) {
    node.lazy = true;
  } else {
    node.data = { url: bookmark.url };
  }
  return node;
}

async function loadVisibleNodes() {
  const rootId = chrome.bookmarks.ROOT_NODE_ID || "0";
  const rootNodes = await chrome.bookmarks.getChildren(rootId);
  return Promise.all(rootNodes.map(async bookmark => {
    if (bookmark.url !== undefined) return toTreeNode(bookmark);

    const children = await chrome.bookmarks.getChildren(bookmark.id);
    return {
      key: bookmark.id,
      title: bookmark.title || "(Untitled folder)",
      folder: true,
      expanded: true,
      children: children.map(toTreeNode)
    };
  }));
}

function renderBookmarkUrl(event, data) {
  const url = data.node.data && data.node.data.url;
  if (url === undefined || !data.node.span) return;

  let urlElement = data.node.span.querySelector(".bookmark-url");
  if (!urlElement) {
    urlElement = document.createElement("span");
    urlElement.className = "bookmark-url";
    data.node.span.appendChild(urlElement);
  }
  urlElement.textContent = url;
}

function initializeTree(nodes) {
  $(bookmarksContainer).fancytree({
    extensions: ["glyph"],
    glyph: {
      preset: "bootstrap3",
      map: {
        _addClass: "bi",
        expanderClosed: "bi-chevron-right",
        expanderLazy: "bi-chevron-right",
        expanderOpen: "bi-chevron-down",
        loading: "bi-arrow-repeat fancytree-helper-spin",
        error: "bi-exclamation-triangle",
        doc: "bi-bookmark",
        docOpen: "bi-bookmark",
        folder: "bi-folder",
        folderOpen: "bi-folder2-open"
      }
    },
    escapeTitles: true,
    autoScroll: true,
    strings: {
      loadError: "Could not load folder. Use Retry above to try again.",
      noData: "No bookmarks."
    },
    nodata: false,
    source: nodes,
    lazyLoad(event, data) {
      data.result = chrome.bookmarks.getChildren(data.node.key).then(children => children.map(toTreeNode));
    },
    loadError(event, data) {
      showStatus(`Could not load "${data.node.title}".`, "alert", () => {
        clearStatus();
        data.node.setFocus();
        data.node.load(true);
      });
    },
    renderNode: renderBookmarkUrl,
    init(event, data) {
      data.tree.$container.addClass("fancytree-connectors");
      const firstNode = data.tree.getFirstChild();
      if (firstNode) firstNode.setActive();
    }
  });
}

async function loadBookmarks() {
  if (rootLoading) return;
  rootLoading = true;
  showStatus("Loading bookmarks...", "status");
  try {
    const nodes = await loadVisibleNodes();
    clearStatus();
    if (!nodes.length) {
      showStatus("No bookmarks.", "status");
    } else {
      initializeTree(nodes);
    }
  } catch (error) {
    showStatus("Could not load bookmarks.", "alert", () => {
      document.getElementById("page-title").focus();
      return loadBookmarks();
    });
  } finally {
    rootLoading = false;
  }
}

$(document).ready(loadBookmarks);
