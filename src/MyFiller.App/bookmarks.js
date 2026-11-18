"use strict";

const bookmarksContainer = document.getElementById("bookmarks");

function showMessage(container, message, retry) {
  container.replaceChildren();
  const text = document.createElement("span");
  text.textContent = message;
  if (retry) {
    text.className = "load-error";
    text.setAttribute("role", "alert");
  } else {
    text.setAttribute("role", "status");
  }
  container.appendChild(text);
  if (retry) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-sm btn-outline-secondary retry";
    button.textContent = "Retry";
    button.addEventListener("click", retry);
    container.appendChild(button);
  }
}

function renderNodes(nodes, container, expandFolders) {
  const list = document.createElement("ul");
  for (const node of nodes) {
    const item = document.createElement("li");
    if (node.url !== undefined) {
      const name = document.createElement("span");
      name.className = "bookmark-name";
      name.textContent = node.title || node.url || "(Untitled bookmark)";
      const url = document.createElement("span");
      url.className = "bookmark-url";
      url.textContent = node.url;
      item.append(name, url);
    } else {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = node.title || "(Untitled folder)";
      const children = document.createElement("div");
      details.append(summary, children);
      item.appendChild(details);

      let loaded = false;
      let loading = false;
      let failed = false;
      async function loadChildren() {
        if (loaded || loading) return;
        loading = true;
        failed = false;
        showMessage(children, "Loading...");
        try {
          const nodes = await chrome.bookmarks.getChildren(node.id);
          children.replaceChildren();
          if (nodes.length) {
            renderNodes(nodes, children, false);
          } else {
            showMessage(children, "Empty folder.");
          }
          loaded = true;
        } catch (error) {
          failed = true;
          showMessage(children, "Could not load this folder.", () => {
            summary.focus();
            loadChildren();
          });
        } finally {
          loading = false;
        }
      }

      details.addEventListener("toggle", () => {
        if (details.open && !failed) loadChildren();
      });
      if (expandFolders) {
        details.open = true;
        loadChildren();
      }
    }
    list.appendChild(item);
  }
  container.appendChild(list);
}

let rootLoading = false;
async function loadBookmarks() {
  if (rootLoading) return;
  rootLoading = true;
  showMessage(bookmarksContainer, "Loading...");
  try {
    const nodes = await chrome.bookmarks.getChildren(chrome.bookmarks.ROOT_NODE_ID || "0");
    bookmarksContainer.replaceChildren();
    if (nodes.length) {
      renderNodes(nodes, bookmarksContainer, true);
    } else {
      showMessage(bookmarksContainer, "No bookmarks.");
    }
  } catch (error) {
    showMessage(bookmarksContainer, "Could not load bookmarks.", () => {
      document.getElementById("page-title").focus();
      loadBookmarks();
    });
  } finally {
    rootLoading = false;
  }
}

loadBookmarks();
