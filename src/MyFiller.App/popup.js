const LOGIN_PAGE_ACCOUNT = "LOGIN_PAGE_ACCOUNT";


let tableShowAll = null;
let tableValuesLists = null;
let tableListValues = null;
let valuesListDraft = null;
let editingListValueId = null;
let managementMode = null;
let draggedActionSetField = null;



$(document).ready(async function() {
  const btnManageActionSets = $('#btnManageActionSets')[0];
  btnManageActionSets.onClick("show", function() {
    hideManageValuesLists();
    resetToggleButton($('#btnManageValuesLists')[0]);
    showManageActionSets();
  });
  btnManageActionSets.onClick("hide", function() {
    hideManageActionSets();
  });

  const btnManageValuesLists = $('#btnManageValuesLists')[0];
  btnManageValuesLists.onClick("show", function() {
    hideManageActionSets();
    resetToggleButton($('#btnManageActionSets')[0]);
    showManageValuesLists();
  });
  btnManageValuesLists.onClick("hide", function() {
    hideManageValuesLists();
  });

  $("#btnDemo").on("click", function(e) {
    e.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL("demo.html") });
  });

  $("#btnImportBookmarks").on("click", function(e) {
    e.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL("bookmarks.html") });
  });

  $("#btnGetBookmarks").on("click", async function(e) {
    e.preventDefault();
    await exportBookmarks();
  });


  $("#divActionSetDetails").hide();

  $("#divManageActionSets").hide();
  $("#divValuesListDetails").hide();
  $("#divManageValuesLists").hide();
  $("#divNewListValueForm").hide();

  $("#btnClearActionSet").on("click", function(e) {
    e.preventDefault();
    $("#fieldsContainer").empty();
  });

  $("#btnAddField").on("click", function(e) {
    e.preventDefault();
    addActionSetField({ type: "textbox" });
  });

  $("#btnAddSelectValue").on("click", function(e) {
    e.preventDefault();
    addActionSetField({ type: "select", valueType: "value" });
  });

  $("#btnAddToggle").on("click", function(e) {
    e.preventDefault();
    addActionSetField({ type: "toggle", value: false });
  });

  $("#btnAddRadio").on("click", function(e) {
    e.preventDefault();
    addActionSetField({ type: "radio" });
  });

  $("#btnAddClick").on("click", function(e) {
    e.preventDefault();
    addActionSetField({ type: "click" });
  });

  $("#btnAddPause").on("click", function(e) {
    e.preventDefault();
    addActionSetField({ type: "pause" });
  });

  $("#btnSaveActionSet").on("click", async function(e) {
    e.preventDefault();
    await saveActionSet();
  });

  $("#btnActionSetCancel").on("click", async function(e) {
    e.preventDefault();
    cancelActionSetEdit();
  });

  $("#fieldsContainer").on("click", ".btn-remove-field", function(e) {
    e.preventDefault();
    $(this).closest(".frm-field").remove();
    updateActionSetFieldNumbers();
  });

  $("#fieldsContainer").on("click", ".field-selector-toggle", async function(e) {
    e.preventDefault();
    await toggleFieldSelectorOptions(this.closest(".field-selector-control"));
  });

  $("#fieldsContainer").on("click", ".field-value-toggle", async function(e) {
    e.preventDefault();
    await toggleFieldValueOptions(this.closest(".field-value-control"));
  });

  $("#fieldsContainer").on("input", ".field-selector", function() {
    refreshOpenFieldValueOptions(this.closest(".frm-field"));
  });

  $("#fieldsContainer").on("change", ".field-value-type", function() {
    updateFieldRandomState(this.closest(".frm-field"));
    refreshOpenFieldValueOptions(this.closest(".frm-field"));
  });

  $("#fieldsContainer").on("change", ".field-values-list", function() {
    const field = this.closest(".frm-field");
    const valueControl = field.querySelector(".field-value-control");
    const toggle = valueControl.querySelector(".field-value-toggle");
    toggle.hidden = !this.value;
    closeFieldValueOptions(valueControl);
  });

  $("#fieldsContainer").on("change", ".textbox-value-source", function() {
    updateTextboxValueSource(this.closest(".frm-field"));
  });

  $('#btnSendLoginData').on('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab?.url) return;

    const data = {"username": "dreznik@input1.com", "password": "Access11"};
    await chrome.storage.local.set({ [LOGIN_PAGE_ACCOUNT]: data });
    document.getElementById('status').innerText = "Data saved!";

    const result = await chrome.storage.local.get([LOGIN_PAGE_ACCOUNT]);
    console.log("Retrieved result: ", result);

    const dataToFill = result[LOGIN_PAGE_ACCOUNT];
    console.log("Retrieved data for autofill:", dataToFill);

    if (!dataToFill) {
      document.getElementById('status').innerText = "No data found.";
      return;
    }

    // 3. Send a message containing the data directly to content.js running inside the tab
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: "FILL_FORM_BEGIN", payload: dataToFill });
      document.getElementById('status').innerText = response?.status || "Done!";
    } catch (error) {
      document.getElementById('status').innerText = "Error: Refresh the page.";
    }
  });

  await loadActionLinks();


  $("#btnAddActionSet").on("click", function(e) {
    e.preventDefault();
    beginAddActionSet();
  });

  $("#btnAddValuesList").on("click", function(e) {
    e.preventDefault();
    beginAddValuesList();
  });

  $("#btnSaveValuesList").on("click", async function(e) {
    e.preventDefault();
    await saveValuesList();
  });

  $("#btnCancelValuesList").on("click", function(e) {
    e.preventDefault();
    cancelValuesListEdit();
  });

  $("#btnAddListValue").on("click", function(e) {
    e.preventDefault();
    $("#txtNewListValue").val("");
    $("#divNewListValueForm").show();
    $("#btnAddListValue").hide();
  });

  $("#btnSaveNewListValue").on("click", function(e) {
    e.preventDefault();
    addListValue($("#txtNewListValue").val() || "");
  });

  $("#btnCancelNewListValue").on("click", function(e) {
    e.preventDefault();
    $("#divNewListValueForm").hide();
    $("#btnAddListValue").show();
  });


});

function getPageActionSets(actionSets, pageUrl) {
  return actionSets
    .filter(actionSet => DRE.UrlUtils.matchesPageUrl(
      actionSet.pageUrl,
      pageUrl,
      actionSet.pageSelector
    ))
    .sort((left, right) => getPageActionSelectorOrder(left) - getPageActionSelectorOrder(right));
}

function getPinnedActionSets(actionSets) {
  return actionSets
    .filter(actionSet => actionSet.isPinned === true)
    .sort((left, right) => {
      const byName = String(left.name || "").localeCompare(
        String(right.name || ""),
        undefined,
        { sensitivity: "base" }
      );
      return byName || String(left.id || "").localeCompare(String(right.id || ""));
    });
}

async function loadActionLinks() {
  try {
    const actionSets = await DRE.ActionSetRepository.getAll();
    renderActionLinks("pinnedActions", getPinnedActionSets(actionSets), "No pinned actions");

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const pageActionSets = tab?.url ? getPageActionSets(actionSets, tab.url) : [];
    renderActionLinks("pageActions", pageActionSets, "No matching actions");
  } catch (error) {
    $("#status").text(`Unable to load actions: ${error.message}`);
  }
}

function renderActionLinks(containerId, actionSets, emptyMessage) {
  const container = document.getElementById(containerId);
  container.replaceChildren();

  if (actionSets.length === 0) {
    const emptyState = document.createElement("span");
    emptyState.className = "action-links-empty";
    emptyState.textContent = emptyMessage;
    container.appendChild(emptyState);
    return;
  }

  actionSets.forEach(actionSet => {
    const link = document.createElement("a");
    link.href = "#";
    link.className = "button-custom-small href-button-circle-sm blue-circle action-set-link";
    if (containerId === "pinnedActions") {
      link.classList.add("pinned-action-set-link");
    }
    link.textContent = actionSet.name || "(Unnamed action set)";
    link.addEventListener("click", async event => {
      event.preventDefault();
      await runActionSet(actionSet);
    });
    container.appendChild(link);
  });
}

async function runActionSet(actionSet) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id == null || !tab.url) {
      $("#status").text("No active page is available.");
      return;
    }

    const response = await chrome.tabs.sendMessage(tab.id, {
      action: "FILL_STORED_DATA_BEGIN",
      payload: actionSet
    });
    $("#status").text(response?.status || "Done!");
  } catch (error) {
    $("#status").text(`Unable to run action: ${error.message}`);
  }
}

function getPageActionSelectorOrder(actionSet) {
  return {
    "full-url": 0,
    "url-only": 1,
    "domain-only": 2
  }[actionSet.pageSelector || "full-url"] ?? 3;
}

async function exportBookmarks() {
  $("#bookmarksExportError").text("");
  try {
    const tree = await chrome.bookmarks.getTree();
    const json = JSON.stringify(tree, null, 2);
    await chrome.downloads.download({
      url: "data:application/json;charset=utf-8," + encodeURIComponent(json),
      filename: "chrome-bookmarks.json"
    });
  } catch (error) {
    $("#bookmarksExportError").text("Could not export bookmarks or start the download. Please try again.");
  }
}


async function showManageActionSets() {
  managementMode = "action-sets";
  $("#actionCards").hide();
  $("#divManageActionSets").show();
  if (!tableShowAll) {
    tableShowAll = initTable("#tableAll");
  }
  await updateGrid(tableShowAll);
  await refreshValuesListMenus();
  tableShowAll.redraw(true);
}

async function hideManageActionSets() {
  $("#divManageActionSets").hide();
  if (managementMode === "action-sets") {
    managementMode = null;
  }
  if (!managementMode) {
    $("#actionCards").show();
  }
}

function resetToggleButton(button) {
  if (button && button.activeState !== 0) {
    button.activeState = 0;
    button.render();
  }
}

async function showManageValuesLists() {
  managementMode = "values-lists";
  $("#actionCards").hide();
  $("#divManageValuesLists").show();
  if (!tableValuesLists) {
    tableValuesLists = initValuesListsTable();
  }
  await updateValuesListsGrid();
  await refreshValuesListMenus();
  tableValuesLists.redraw(true);
}

function hideManageValuesLists() {
  $("#divManageValuesLists").hide();
  if (managementMode === "values-lists") {
    managementMode = null;
  }
  if (!managementMode) {
    $("#actionCards").show();
  }
}

function initValuesListsTable() {
  return new Tabulator("#tableValuesLists", {
    data: [],
    layout: "fitColumns",
    placeholder: "No values lists yet.",
    columns: [
      { title: "Name", field: "name", vertAlign: "middle", resizable: true },
      {
        title: "Actions",
        width: 120,
        resizable: false,
        formatter: valuesListActionsFormatter,
        cellClick: valuesListCellClick
      }
    ]
  });
}

function valuesListEntityToGridItem(list) {
  return { id: list.id, name: list.name || "", data: list };
}

function valuesListActionsFormatter() {
  return '<button class="btn btn-sm btn-primary btn-edit-values-list" title="Edit"><i class="bi bi-pencil-square"></i></button>' +
    '<button class="btn btn-sm btn-danger btn-remove-values-list" title="Remove"><i class="bi bi-trash"></i></button>';
}

async function valuesListCellClick(event, cell) {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }
  const list = cell.getRow().getData().data;
  if (button.classList.contains("btn-edit-values-list")) {
    beginEditValuesList(list);
    return;
  }
  if (button.classList.contains("btn-remove-values-list") &&
      window.confirm(`Remove values list "${list.name}"?`)) {
    await DRE.ValuesListRepository.remove(list.id);
    if (valuesListDraft?.id === list.id) {
      cancelValuesListEdit();
    }
    await updateValuesListsGrid();
    await refreshValuesListMenus();
  }
}

async function updateValuesListsGrid() {
  if (!tableValuesLists) {
    return;
  }
  const lists = await DRE.ValuesListRepository.getAll();
  await tableValuesLists.setData(lists.map(valuesListEntityToGridItem));
}

function copyValuesList(list) {
  return {
    id: list.id || crypto.randomUUID(),
    name: list.name || "",
    values: Array.isArray(list.values) ? list.values.map(value =>
      typeof value === "object" && value !== null
        ? { id: value.id || crypto.randomUUID(), value: value.value ?? "" }
        : { id: crypto.randomUUID(), value: value ?? "" }
    ) : []
  };
}

function beginAddValuesList() {
  beginEditValuesList(DRE.ValuesListRepository.getNew());
}

function beginEditValuesList(list) {
  valuesListDraft = copyValuesList(list);
  editingListValueId = null;
  $("#txtValuesListName").val(valuesListDraft.name);
  $("#divNewListValueForm").hide();
  $("#btnAddListValue").show();
  $("#divValuesListDetails").show();
  if (tableListValues) {
    tableListValues.destroy();
  }
  tableListValues = new Tabulator("#tableListValues", {
    data: valuesListDraft.values,
    layout: "fitColumns",
    placeholder: "No values yet.",
    columns: [
      { title: "Value", field: "value", formatter: listValueFormatter, vertAlign: "middle" },
      {
        title: "Actions",
        width: 150,
        resizable: false,
        formatter: listValueActionsFormatter,
        cellClick: listValueCellClick
      }
    ]
  });
}

function listValueFormatter(cell) {
  const value = cell.getValue();
  const row = cell.getRow().getData();
  if (row.id !== editingListValueId) {
    return value;
  }
  const input = document.createElement("input");
  input.type = "text";
  input.className = "form-control form-control-sm value-list-inline-input";
  input.value = value ?? "";
  input.setAttribute("aria-label", "Edit value");
  return input;
}

function listValueActionsFormatter(cell) {
  const row = cell.getRow().getData();
  if (row.id === editingListValueId) {
    return '<button class="btn btn-sm btn-success btn-save-list-value" title="Save"><i class="bi bi-check-lg"></i></button>' +
      '<button class="btn btn-sm btn-secondary btn-cancel-list-value" title="Cancel"><i class="bi bi-x-lg"></i></button>' +
      '<button class="btn btn-sm btn-danger btn-delete-list-value" title="Delete"><i class="bi bi-trash"></i></button>';
  }
  return '<button class="btn btn-sm btn-primary btn-edit-list-value" title="Edit"><i class="bi bi-pencil-square"></i></button>' +
    '<button class="btn btn-sm btn-danger btn-delete-list-value" title="Delete"><i class="bi bi-trash"></i></button>';
}

async function listValueCellClick(event, cell) {
  const button = event.target.closest("button");
  if (!button || !valuesListDraft) {
    return;
  }
  const value = cell.getRow().getData();
  if (button.classList.contains("btn-edit-list-value")) {
    editingListValueId = value.id;
  } else if (button.classList.contains("btn-save-list-value")) {
    commitEditingListValue(cell.getRow());
  } else if (button.classList.contains("btn-cancel-list-value")) {
    editingListValueId = null;
  } else if (button.classList.contains("btn-delete-list-value")) {
    valuesListDraft.values = valuesListDraft.values.filter(item => item.id !== value.id);
    editingListValueId = null;
  }
  await tableListValues.setData(valuesListDraft.values);
}

function commitEditingListValue(row) {
  const input = row.getElement().querySelector(".value-list-inline-input");
  const value = valuesListDraft.values.find(item => item.id === editingListValueId);
  if (input && value) {
    value.value = input.value;
  }
  editingListValueId = null;
}

async function addListValue(value) {
  if (!valuesListDraft) {
    return;
  }
  valuesListDraft.values.push({ id: crypto.randomUUID(), value });
  await tableListValues.setData(valuesListDraft.values);
  $("#txtNewListValue").val("");
  $("#divNewListValueForm").hide();
  $("#btnAddListValue").show();
}

async function saveValuesList() {
  if (!valuesListDraft) {
    return;
  }
  if (editingListValueId) {
    const row = tableListValues.getRows().find(item => item.getData().id === editingListValueId);
    if (row) {
      commitEditingListValue(row);
    }
  }
  valuesListDraft.name = $("#txtValuesListName").val() || "";
  await DRE.ValuesListRepository.upsert(valuesListDraft);
  valuesListDraft = null;
  editingListValueId = null;
  $("#divValuesListDetails").hide();
  await updateValuesListsGrid();
  await refreshValuesListMenus();
}

function cancelValuesListEdit() {
  valuesListDraft = null;
  editingListValueId = null;
  $("#divValuesListDetails").hide();
}

async function refreshValuesListMenu(field, preferredSelectedId) {
  const lists = await DRE.ValuesListRepository.getAll();
  const fields = field
    ? [field]
    : Array.from(document.querySelectorAll(".field-values-list"));
  fields.forEach(currentField => {
    const select = currentField.matches(".field-values-list")
      ? currentField
      : currentField.querySelector(".field-values-list");
    if (!select) {
      return;
    }
    const selectedId = preferredSelectedId ?? select.value;
    select.replaceChildren();
    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = lists.length ? "No values list" : "No values lists available";
    select.appendChild(emptyOption);
    lists.forEach(list => {
      const option = document.createElement("option");
      option.value = list.id;
      option.textContent = list.name;
      select.appendChild(option);
    });
    const owner = currentField.matches(".field-values-list") ? currentField.closest?.(".frm-field") : currentField;
    const source = owner?.querySelector(".textbox-value-source");
    const missingRandomList = source?.value === "random-list" && selectedId && !lists.some(list => list.id === selectedId);
    if (missingRandomList) {
      const option = document.createElement("option");
      option.value = selectedId;
      option.textContent = `Missing list (${selectedId})`;
      select.appendChild(option);
    }
    select.value = lists.some(list => list.id === selectedId) || missingRandomList ? selectedId : "";
    const valueToggle = (owner || currentField).querySelector(".field-value-toggle");
    if (valueToggle) {
      valueToggle.hidden = !select.value || Boolean(source && source.value !== "fixed-list");
    }
  });
}

async function refreshValuesListMenus() {
  await refreshValuesListMenu();
}


async function beginAddActionSet() {
  clearActionSetDetails();

  await populateActionSetDetails(null);
}

async function beginEditActionSet(actionSet) {
  clearActionSetDetails();

  await populateActionSetDetails(actionSet.id);
}

async function updateGrid(gridTable) {
  const fullData = await DRE.ActionSetRepository.getAll();
  const all = fullData.map(item => actionSetEntityToGridItem(item));
  await gridTable.setData(all);
}

async function saveActionSet() {
  const pageData = readActionSetFromForm();
  try {
    await validateTextboxSources(pageData.values);
  } catch (error) {
    $("#status").text(`Unable to save action set: ${error.message}`);
    return;
  }
  await DRE.ActionSetRepository.upsert(pageData);
  $("#txtActionSetId").val(pageData.id);
  await updateGrid(tableShowAll);
  $("#status").text("");
}

async function validateTextboxSources(values) {
  for (const [index, field] of values.entries()) {
    const source = field.valueSource;
    if (!source) continue;
    try {
      if (source.type === "random-list") {
        const list = await DRE.ValuesListRepository.findById(source.listId);
        if (!list || !Array.isArray(list.values) || list.values.length === 0) {
          throw new Error("choose an existing, non-empty values list");
        }
      } else {
        DRE.TextboxValueSource.validateRange(source);
      }
    } catch (error) {
      throw new Error(`field ${index + 1}: ${error.message}`);
    }
  }
}

function cancelActionSetEdit() {
  $("#txtActionSetId").val("");
  $("#fieldsContainer").empty();
  $("#divActionSetDetails").hide();
  $("#btnActionSetCancel").hide();
  $("#btnSetValues").show();
}

function initTable(containerId) {
  return new Tabulator(containerId, {
    data: [],
    layout: "fitColumns",
    columns: buildColumnsDefinition(),
  });
}

function actionSetEntityToGridItem (item) {
  return {
    id: item.id,
    name: item.name || "",
    isPinned: item.isPinned === true ? "Yes" : "No",
    data: item
  };
}

function buildColumnsDefinition() {
  return [{ 
      title: "Name", 
      field: "name",
      vertAlign: "middle",
      resizable:true
    }, { 
      title: "Pinned", 
      field: "isPinned",
      width: 70,
      vertAlign: "middle",
      resizable:false
    }, {
      title: "Action",
      width: 120,
      resizable:false,
      formatter: buttonsCellFormatter,
      cellClick: cellClickHandler
    }
  ];
}

function buttonsCellFormatter(cell, formatterParams, onRendered) {
  const rowData = cell.getRow().getData();
  const isPinned = rowData.isPinned === "Yes";

  let buttons = ``;
  buttons += `<button class="btn btn-sm btn-primary btn-edit"   title="Edit"  ><i class="bi bi-pencil-square"></i></button>`;
  const pinAction = isPinned ? "btn-unpin" : "btn-pin";
  const pinTitle = isPinned ? "Unpin" : "Pin";
  const pinIcon = isPinned ? "bi-pin-angle-fill" : "bi-pin-angle";
  buttons += `<button class="btn btn-sm btn-warning ${pinAction}" title="${pinTitle}"><i class="bi ${pinIcon}"></i></button>`;
  buttons += `<button class="btn btn-sm btn-danger  btn-delete" title="Delete"><i class="bi bi-trash"></i></button>`;
  return buttons; 
}

async function cellClickHandler(e, cell) {
  const row = cell.getRow();
  const item = row.getData();
  const data = item.data;

  let doUpdateGrid = false;

  if ($(e.target.closest("button")).hasClass("btn-edit")) {
    beginEditActionSet(data);
    doUpdateGrid = false;
  }

  if ($(e.target.closest("button")).hasClass("btn-pin")) {
    await DRE.ActionSetRepository.pin(data.id);
    doUpdateGrid = true;
  }

  if ($(e.target.closest("button")).hasClass("btn-unpin")) {
    await DRE.ActionSetRepository.unpin(data.id);
    doUpdateGrid = true;
  }

  if ($(e.target.closest("button")).hasClass("btn-delete")) {
    console.log("Delete", data);
    await DRE.ActionSetRepository.remove(data.id);
    doUpdateGrid = true;
  }

  if (doUpdateGrid) {
    await updateGrid(tableShowAll);
  }
}


async function populateActionSetDetails(actionSetId) {
  const fullData = await DRE.ActionSetRepository.getAll();

  let item = await DRE.ActionSetRepository.findById(actionSetId)
    ?? DRE.ActionSetRepository.getNew();

  await populateActionSetForm(item);

  $("#actionSetDetails").show();

  $("#divActionSetDetails").show();
}

function readActionSetFromForm() {
  const urlPathControl = document.getElementById("urlPathControl") || null;
  var pageUrl = urlPathControl?.getVal() || null;
  var pageData = {
    id: $("#txtActionSetId").val() || crypto.randomUUID(),
    isPinned: $("#chbxIsPinned").is(":checked"),
    name: $("#txtSetName").val() || "",
    pageSelector: pageUrl?.urlPartType || "full-url",
    pageUrl: pageUrl?.url || "",
    values: []
  };

  $("#fieldsContainer").find(".frm-field").each(function() {
    const fieldType = ["select", "toggle", "radio", "click", "pause"].includes(this.dataset.fieldType) ? this.dataset.fieldType : "textbox";
    if (fieldType === "pause") {
      pageData.values.push({ type: fieldType, duration: $(this).find(".field-duration").val() });
      return;
    }

    const fieldSelector = $(this).find(".field-selector").val();
    if (fieldType === "click") {
      pageData.values.push({ type: fieldType, selector: fieldSelector });
      return;
    }

    const fieldValue = $(this).find(".field-value").val();

    if (fieldType === "select") {
      const valueType = ["value", "text", "number", "random"].includes($(this).find(".field-value-type").val())
        ? $(this).find(".field-value-type").val()
        : "value";
      pageData.values.push({ type: fieldType, selector: fieldSelector, valueType, value: fieldValue });
    } else if (fieldType === "toggle") {
      pageData.values.push({ type: fieldType, selector: fieldSelector, value: fieldValue === "checked" });
    } else if (fieldType === "radio") {
      const valueType = ["value", "text", "number", "random"].includes($(this).find(".field-value-type").val())
        ? $(this).find(".field-value-type").val()
        : "value";
      pageData.values.push({ type: fieldType, selector: fieldSelector, valueType, value: fieldValue });
    } else {
      const valuesListId = $(this).find(".field-values-list").val();
      const sourceControl = this.querySelector(".textbox-value-source");
      const sourceType = sourceControl?.value || "manual";
      let valueSource;
      if (sourceType === "random-list") {
        valueSource = { type: sourceType, listId: valuesListId || "" };
      } else if (sourceType === "random-integer" || sourceType === "random-decimal") {
        valueSource = {
          type: sourceType,
          start: $(this).find(".range-start").val(),
          end: $(this).find(".range-end").val(),
          ...(sourceType === "random-integer"
            ? { step: $(this).find(".range-step").val() }
            : { precision: $(this).find(".range-precision").val() })
        };
      } else if (sourceType !== "manual" && sourceType !== "fixed-list") {
        valueSource = { type: sourceType };
      }
      pageData.values.push({
        type: fieldType,
        selector: fieldSelector,
        value: fieldValue,
        ...(valuesListId && !valueSource && (!sourceControl || sourceType === "fixed-list") ? { valuesListId } : {}),
        ...(valueSource ? { valueSource } : {})
      });
    }
  });

  return pageData;
}

async function addActionSetField(field) {
  const fieldType = ["select", "toggle", "radio", "click", "pause"].includes(field?.type) ? field.type : "textbox";
  const templateId = fieldType === "select" ? "selectFieldTemplate" : fieldType === "toggle" ? "toggleFieldTemplate" : fieldType === "radio" ? "radioFieldTemplate" : fieldType === "click" ? "clickFieldTemplate" : fieldType === "pause" ? "pauseFieldTemplate" : "fieldTemplate";
  const template = document.getElementById(templateId);
  const fieldsContainer = document.getElementById("fieldsContainer");
  if (!template || !fieldsContainer) {
    return;
  }

  const clone = template.firstElementChild.cloneNode(true);
  const dragHandle = document.createElement("button");
  dragHandle.type = "button";
  dragHandle.className = "field-drag-handle";
  dragHandle.draggable = true;
  dragHandle.title = "Drag to reorder";
  dragHandle.setAttribute("aria-label", "Drag to reorder field");
  dragHandle.innerHTML = '<i class="bi bi-grip-vertical" aria-hidden="true"></i>';
  clone.insertBefore(dragHandle, clone.querySelector(".field-order"));
  dragHandle.addEventListener("dragstart", event => {
    draggedActionSetField = clone;
    clone.classList.add("is-dragging");
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", "");
    }
  });
  dragHandle.addEventListener("dragend", () => {
    clone.classList.remove("is-dragging");
    draggedActionSetField = null;
  });
  clone.addEventListener("dragover", event => {
    if (!draggedActionSetField || draggedActionSetField === clone) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
  });
  clone.addEventListener("drop", event => {
    event.preventDefault();
    if (!draggedActionSetField || draggedActionSetField === clone) {
      return;
    }
    const rect = clone.getBoundingClientRect();
    const insertAfter = event.clientY >= rect.top + rect.height / 2;
    const reference = insertAfter ? clone.nextElementSibling : clone;
    if (reference !== draggedActionSetField) {
      fieldsContainer.insertBefore(draggedActionSetField, reference);
      updateActionSetFieldNumbers();
    }
  });

  const selectorControl = clone.querySelector(".field-selector");
  if (selectorControl) {
    selectorControl.value = field?.selector ?? "";
  }
  const durationControl = clone.querySelector(".field-duration");
  if (durationControl) {
    durationControl.value = field?.duration ?? "";
  }
  const valueControl = clone.querySelector(".field-value");
  if (valueControl) {
    valueControl.value = field?.value ?? "";
  }

  if (fieldType === "select") {
    const valueType = ["value", "text", "number", "random"].includes(field?.valueType) ? field.valueType : "value";
    clone.querySelector(".field-value-type").value = valueType;
  } else if (fieldType === "radio") {
    const valueType = ["value", "text", "number", "random"].includes(field?.valueType) ? field.valueType : "value";
    clone.querySelector(".field-value-type").value = valueType;
  } else if (fieldType === "toggle") {
    clone.querySelector(".field-value").value = field?.value === true ? "checked" : "unchecked";
  } else if (fieldType === "textbox" && clone.querySelector(".textbox-value-source")) {
    const source = field?.valueSource;
    const sourceControl = clone.querySelector(".textbox-value-source");
    if (source && !["random-list", "random-integer", "random-decimal"].includes(source.type)) {
      const option = document.createElement("option");
      option.value = source.type;
      option.textContent = `Unsupported source (${source.type})`;
      sourceControl.appendChild(option);
    }
    sourceControl.value = source?.type || (field?.valuesListId ? "fixed-list" : "manual");
    clone.querySelector(".range-start").value = source?.start ?? "";
    clone.querySelector(".range-end").value = source?.end ?? "";
    clone.querySelector(".range-step").value = source?.step ?? "";
    clone.querySelector(".range-precision").value = source?.precision ?? "";
    updateTextboxValueSource(clone);
  }

  fieldsContainer.appendChild(clone);
  updateFieldRandomState(clone);
  updateActionSetFieldNumbers();
  if (clone.querySelector(".field-values-list")) {
    await refreshValuesListMenu(clone, field?.valueSource?.listId ?? field?.valuesListId);
  }
}

function updateTextboxValueSource(field) {
  const type = field.querySelector(".textbox-value-source").value;
  const list = field.querySelector(".field-values-list");
  const control = field.querySelector(".field-value-control");
  const range = field.querySelector(".textbox-range");
  list.hidden = type !== "fixed-list" && type !== "random-list";
  control.hidden = type !== "manual" && type !== "fixed-list";
  range.hidden = type !== "random-integer" && type !== "random-decimal";
  field.querySelector(".range-step").hidden = type !== "random-integer";
  field.querySelector(".range-precision").hidden = type !== "random-decimal";
  closeFieldValueOptions(control);
  control.querySelector(".field-value-toggle").hidden = type !== "fixed-list" || !list.value;
}

function updateActionSetFieldNumbers() {
  let fieldNumber = 0;
  $("#fieldsContainer").find(".frm-field").each(function() {
    fieldNumber += 1;
    const orderLabel = this.querySelector(".field-order");
    if (orderLabel) {
      orderLabel.textContent = `${fieldNumber}.`;
      orderLabel.setAttribute("aria-label", `Field ${fieldNumber}`);
    }
  });
}

function updateFieldRandomState(field) {
  const valueType = field?.querySelector(".field-value-type")?.value;
  if (!["select", "radio"].includes(field?.dataset.fieldType)) {
    return;
  }

  const isRandom = valueType === "random";
  const value = field.querySelector(".field-value");
  const toggle = field.querySelector(".field-value-toggle");
  if (value) {
    value.disabled = isRandom;
  }
  if (toggle) {
    toggle.hidden = isRandom;
  }
  if (isRandom) {
    const valueControl = field.querySelector(".field-value-control");
    if (valueControl?.classList.contains("is-open")) {
      closeFieldValueOptions(valueControl);
    }
  }
}

async function toggleFieldSelectorOptions(selectorControl) {
  const toggle = selectorControl.querySelector(".field-selector-toggle");
  const icon = toggle.querySelector("i");
  const optionsList = selectorControl.querySelector(".field-selector-options");
  const isOpen = selectorControl.classList.contains("is-open");

  if (isOpen) {
    selectorControl.classList.remove("is-open");
    optionsList.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    icon.classList.replace("bi-chevron-up", "bi-chevron-down");
    return;
  }

  document.querySelectorAll(".field-selector-control.is-open").forEach(closeFieldSelectorOptions);
  selectorControl.classList.add("is-open");
  optionsList.hidden = false;
  optionsList.textContent = "";
  toggle.setAttribute("aria-expanded", "true");
  icon.classList.replace("bi-chevron-down", "bi-chevron-up");

  const showMessage = message => {
    const messageElement = document.createElement("div");
    messageElement.className = "field-selector-empty";
    messageElement.textContent = message;
    optionsList.replaceChildren(messageElement);
  };

  const field = selectorControl.closest(".frm-field");
  const isRadio = field?.dataset.fieldType === "radio";

  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      showMessage("No active page found.");
      return;
    }

    const request = { inputType: field.dataset.fieldType };
    const response = tab.url?.startsWith(chrome.runtime.getURL("demo.html"))
      ? await chrome.runtime.sendMessage({
        ...request,
        action: "GET_DEMO_SELECTOR_OPTIONS",
        tabId: tab.id
      })
      : await chrome.tabs.sendMessage(tab.id, {
        ...request,
        action: "GET_SELECTOR_OPTIONS"
      });
    if (!selectorControl.classList.contains("is-open")) {
      return;
    }

    if (!Array.isArray(response?.options) || response.options.length === 0) {
      showMessage(isRadio ? "No named radio groups found." : "No matching input IDs found.");
      return;
    }

    response.options.forEach(value => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "field-selector-option";
      option.setAttribute("role", "option");
      option.textContent = isRadio ? value : `#${value}`;
      option.dataset.selector = isRadio ? value : `#${CSS.escape(value)}`;
      option.addEventListener("click", () => {
        selectorControl.querySelector(".field-selector").value = option.dataset.selector;
        selectorControl.querySelector(".field-selector").dispatchEvent(new Event("input", { bubbles: true }));
        closeFieldSelectorOptions(selectorControl);
      });
      optionsList.appendChild(option);
    });
  } catch {
    if (selectorControl.classList.contains("is-open")) {
      showMessage(isRadio
        ? "Unable to load radio groups. Refresh the page and try again."
        : "Unable to load IDs. Refresh the page and try again.");
    }
  }
}

function closeFieldSelectorOptions(selectorControl) {
  selectorControl.classList.remove("is-open");
  selectorControl.querySelector(".field-selector-options").hidden = true;
  const toggle = selectorControl.querySelector(".field-selector-toggle");
  toggle.setAttribute("aria-expanded", "false");
  toggle.querySelector("i").classList.replace("bi-chevron-up", "bi-chevron-down");
}

async function toggleFieldValueOptions(valueControl) {
  if (valueControl.classList.contains("is-open")) {
    closeFieldValueOptions(valueControl);
    return;
  }

  document.querySelectorAll(".field-value-control.is-open").forEach(closeFieldValueOptions);
  valueControl.classList.add("is-open");
  valueControl.querySelector(".field-value-options").hidden = false;
  const toggle = valueControl.querySelector(".field-value-toggle");
  toggle.setAttribute("aria-expanded", "true");
  toggle.querySelector("i").classList.replace("bi-chevron-down", "bi-chevron-up");
  const field = valueControl.closest(".frm-field");
  if (field?.dataset.fieldType === "textbox") {
    await loadTextboxValueOptions(valueControl);
  } else {
    await loadFieldValueOptions(valueControl);
  }
}

async function loadTextboxValueOptions(valueControl) {
  const field = valueControl.closest(".frm-field");
  const listSelect = field.querySelector(".field-values-list");
  const listId = listSelect.value;
  const optionsList = valueControl.querySelector(".field-value-options");
  optionsList.textContent = "";

  const showMessage = message => {
    const messageElement = document.createElement("div");
    messageElement.className = "field-selector-empty";
    messageElement.textContent = message;
    optionsList.replaceChildren(messageElement);
  };

  if (!listId) {
    showMessage("Choose a values list first.");
    return;
  }

  const isCurrentRequest = () =>
    valueControl.classList.contains("is-open") &&
    listSelect.value === listId;

  const list = await DRE.ValuesListRepository.findById(listId);
  if (!isCurrentRequest()) {
    return;
  }
  if (!list || !Array.isArray(list.values) || list.values.length === 0) {
    showMessage("No values in this list.");
    return;
  }

  list.values.forEach(item => {
    const value = typeof item === "object" && item !== null ? item.value : item;
    const option = document.createElement("button");
    option.type = "button";
    option.className = "field-selector-option";
    option.setAttribute("role", "option");
    option.textContent = value ?? "";
    option.addEventListener("click", () => {
      valueControl.querySelector(".field-value").value = value ?? "";
      closeFieldValueOptions(valueControl);
    });
    optionsList.appendChild(option);
  });
}

async function loadFieldValueOptions(valueControl) {
  const field = valueControl.closest(".frm-field");
  const selector = field.querySelector(".field-selector").value.trim();
  const valueType = field.querySelector(".field-value-type").value || "value";
  const optionsList = valueControl.querySelector(".field-value-options");
  optionsList.textContent = "";

  const showMessage = message => {
    const messageElement = document.createElement("div");
    messageElement.className = "field-selector-empty";
    messageElement.textContent = message;
    optionsList.replaceChildren(messageElement);
  };

  if (!selector) {
    showMessage("Choose a control first.");
    return;
  }

  const isCurrentRequest = () =>
    valueControl.classList.contains("is-open") &&
    field.querySelector(".field-selector").value.trim() === selector &&
    (field.querySelector(".field-value-type").value || "value") === valueType;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      if (isCurrentRequest()) showMessage("No active page found.");
      return;
    }

    const request = { inputType: field.dataset.fieldType, selector };
    const response = tab.url?.startsWith(chrome.runtime.getURL("demo.html"))
      ? await chrome.runtime.sendMessage({
        ...request,
        action: "GET_DEMO_FIELD_VALUE_OPTIONS",
        tabId: tab.id
      })
      : await chrome.tabs.sendMessage(tab.id, {
        ...request,
        action: "GET_FIELD_VALUE_OPTIONS"
      });

    if (!isCurrentRequest()) return;

    const options = Array.isArray(response?.options) ? response.options : [];
    const values = getFieldValueOptionValues(options, valueType);

    if (values.length === 0) {
      showMessage("No matching values found.");
      return;
    }

    values.forEach(optionValue => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "field-selector-option";
      option.setAttribute("role", "option");
      option.textContent = optionValue.text;
      option.addEventListener("click", () => {
        valueControl.querySelector(".field-value").value = optionValue.value;
        closeFieldValueOptions(valueControl);
      });
      optionsList.appendChild(option);
    });
  } catch {
    if (isCurrentRequest()) {
      showMessage("Unable to load values. Refresh the page and try again.");
    }
  }
}

function refreshOpenFieldValueOptions(field) {
  const valueControl = field?.querySelector(".field-value-control");
  if (valueControl?.classList.contains("is-open")) {
    if (field.dataset.fieldType === "textbox") {
      loadTextboxValueOptions(valueControl);
    } else {
      loadFieldValueOptions(valueControl);
    }
  }
}

function closeFieldValueOptions(valueControl) {
  valueControl.classList.remove("is-open");
  valueControl.querySelector(".field-value-options").hidden = true;
  const toggle = valueControl.querySelector(".field-value-toggle");
  toggle.setAttribute("aria-expanded", "false");
  toggle.querySelector("i").classList.replace("bi-chevron-up", "bi-chevron-down");
}

async function populateActionSetForm(item) {
  $("#txtActionSetId").val(item.id || "");
  $("#txtSetName").val(item.name || "");
  $("#chbxIsPinned").prop("checked", Boolean(item.isPinned));

  const urlPathControl = document.getElementById("urlPathControl") || null;
  urlPathControl?.setVal(item.pageUrl || "", item.pageSelector || "full-url");
  
  const values = item?.values;
  if (!!values && Array.isArray(values)) {
    for (const field of values) {
      await addActionSetField({
        ...field,
        type: ["select", "toggle", "radio", "click", "pause"].includes(field?.type) ? field.type : "textbox"
      });
    }
  }
}

function clearActionSetDetails() {
    $("#txtActionSetId").val("");
    $("#txtSetName").val("");
    $("#chbxIsPinned").prop("checked", false);
    $("#fieldsContainer").empty();
}
