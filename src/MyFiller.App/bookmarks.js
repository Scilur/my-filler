"use strict";

const bookmarksContainer = document.getElementById("bookmarks");
const bookmarksStatus = document.getElementById("bookmarks-status");
const importSelectedButton = document.getElementById("btnImportSelected");
let rootLoading = false;
let importInProgress = false;
let bookmarkTree = null;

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

function updateSelectionIntent(node, selected) {
  const descendants = [node];
  node.visit(child => {
    if (child.key !== node.key) descendants.push(child);
  });

  for (let index = descendants.length - 1; index >= 0; index--) {
    const child = descendants[index];
    child._lastSelectIntent = selected;
    if (child.isSelected() !== selected) {
      child.setSelected(selected, { noEvents: true });
    }
  }

  node.visit(child => {
    child._lastSelectIntent = selected;
    if (!selected && child.partsel) {
      child.partsel = false;
      child.renderStatus();
    }
  });
  node._lastSelectIntent = selected;
  if (!selected && node.partsel) {
    node.partsel = false;
    node.renderStatus();
  }

  if (!selected) {
    node.fixSelection3FromEndNodes();
  }
}

function updateAncestorSelectionIntent(node) {
  for (let parent = node.parent; parent && !parent.isRootNode(); parent = parent.parent) {
    if (!parent.partsel) {
      parent._lastSelectIntent = parent.isSelected();
    }
  }
}

function cloneBookmarkSubtree(node) {
  const copy = { ...node };
  if (Array.isArray(node.children)) {
    copy.children = node.children.map(cloneBookmarkSubtree);
  }
  return copy;
}

function filterSelectedBookmarks(nodes, selectedIds) {
  const filtered = [];
  for (const node of nodes) {
    if (selectedIds.has(node.id)) {
      filtered.push(cloneBookmarkSubtree(node));
      continue;
    }

    if (Array.isArray(node.children)) {
      const children = filterSelectedBookmarks(node.children, selectedIds);
      if (children.length) {
        filtered.push({ ...node, children });
      }
    }
  }
  return filtered;
}

function getSelectedNodeIds(tree) {
  const selectedIds = new Set();
  tree.visit(node => {
    if (node.isSelected()) {
      selectedIds.add(node.key);
    }
  });
  return selectedIds;
}

async function importSelectedBookmarks() {
  if (importInProgress) return;

  const selectedIds = getSelectedNodeIds(bookmarkTree);
  if (!selectedIds.size) {
    showStatus("Select at least one bookmark or folder.", "status");
    return;
  }

  importInProgress = true;
  importSelectedButton.disabled = true;
  importSelectedButton.setAttribute("aria-busy", "true");
  showStatus("Preparing selected bookmarks...", "status");
  try {
    const tree = await chrome.bookmarks.getTree();
    const selectedTree = filterSelectedBookmarks(tree, selectedIds);
    if (!selectedTree.length) {
      showStatus("No selected bookmarks were found.", "status");
      return;
    }

    const json = JSON.stringify(selectedTree, null, 2);
    await chrome.downloads.download({
      url: "data:application/json;charset=utf-8," + encodeURIComponent(json),
      filename: "chrome-bookmarks.json"
    });
    clearStatus();
  } catch (error) {
    showStatus("Could not import selected bookmarks or start the download. Please try again.", "alert", () => {
      clearStatus();
      return importSelectedBookmarks();
    });
  } finally {
    importInProgress = false;
    importSelectedButton.disabled = false;
    importSelectedButton.removeAttribute("aria-busy");
  }
}

function initializeTree(nodes) {
  $(bookmarksContainer).fancytree({
    extensions: ["glyph"],
    checkbox: true,
    selectMode: 3,
    glyph: {
      preset: "bootstrap3",
      map: {
        _addClass: "bi",
        checkbox: "bi-square",
        checkboxSelected: "bi-check-square-fill",
        checkboxUnknown: "bi-dash-square-fill",
        expanderClosed: "bi-chevron-right",
        expanderLazy: "bi-chevron-right",
        expanderOpen: "bi-chevron-down",
        loading: "bi-arrow-repeat fancytree-helper-spin",
        error: "bi-exclamation-triangle",
        doc: "bi-bookmark-fill",
        docOpen: "bi-bookmark-fill",
        folder: "bi-folder-fill",
        folderOpen: "bi-folder-fill"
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
      const inheritSelection = data.node.isSelected() || data.node._lastSelectIntent === true;
      data.result = chrome.bookmarks.getChildren(data.node.key).then(children => children.map(bookmark => ({
        ...toTreeNode(bookmark),
        selected: inheritSelection
      })));
    },
    loadChildren(event, data) {
      updateSelectionIntent(
        data.node,
        data.node.isSelected() || data.node._lastSelectIntent === true
      );
    },
    select(event, data) {
      updateSelectionIntent(data.node, data.node.isSelected());
      updateAncestorSelectionIntent(data.node);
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
      bookmarkTree = data.tree;
      importSelectedButton.disabled = false;
      data.tree.$container.addClass("fancytree-connectors");
      const firstNode = data.tree.getFirstChild();
      if (firstNode) firstNode.setActive();
    }
  });
}

importSelectedButton.addEventListener("click", importSelectedBookmarks);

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
