const LOGIN_PAGE_ACCOUNT = "LOGIN_PAGE_ACCOUNT";
const MAIN_PAGE_ACCOUNT = "MAIN-PAGE-ACCOUNT";


let tableShowAll = null;



$(document).ready(async function() {
  const btnManageActionSets = $('#btnManageActionSets')[0];
  btnManageActionSets.onClick("show", function() {
    showManageActionSets();
  });
  btnManageActionSets.onClick("hide", function() {
    hideManageActionSets();
  });

  $("#btnDemo").on("click", function(e) {
    e.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL("demo.html") });
  });


  $("#divActionSetDetails").hide();

  $("#divManageActionSets").hide();
  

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
    refreshOpenFieldValueOptions(this.closest(".frm-field"));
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

  $('#btnSendStoredData').on('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab?.url) return;

    const result = await chrome.storage.local.get([MAIN_PAGE_ACCOUNT]);
    const dataToFill = result[MAIN_PAGE_ACCOUNT];
    
    if (!dataToFill) {
      $("#status").text("No data found.");
      return;
    }

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: "FILL_STORED_DATA_BEGIN", payload: dataToFill });
      $("#status").text(response?.status || "Done!");
    } catch (error) {
      $("#status").text("Error: Refresh the page.");
    }
  });

  


  $("#btnAddActionSet").on("click", function(e) {
    e.preventDefault();
    beginAddActionSet();
  });


});


async function showManageActionSets() {
  tableShowAll = await initTable("#tableAll");
  $("#divManageActionSets").show();
}

async function hideManageActionSets() {
  $("#divManageActionSets").hide();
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
  gridTable.setData(all);
}

async function saveActionSet() {
  const pageData = readActionSetFromForm();
  await DRE.ActionSetRepository.upsert(pageData);
  $("#txtActionSetId").val(pageData.id);
  await updateGrid(tableShowAll);
}

function cancelActionSetEdit() {
  $("#txtActionSetId").val("");
  $("#fieldsContainer").empty();
  $("#divActionSetDetails").hide();
  $("#btnActionSetCancel").hide();
  $("#btnSetValues").show();
}

async function initTable(containerId) {
  const fullData = await DRE.ActionSetRepository.getAll();
  const all = fullData.map(item => actionSetEntityToGridItem(item));
  return new Tabulator(containerId, {
    data: all,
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

  populateActionSetForm(item);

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
      const valueType = $(this).find(".field-value-type").val() || "value";
      pageData.values.push({ type: fieldType, selector: fieldSelector, valueType, value: fieldValue });
    } else if (fieldType === "toggle") {
      pageData.values.push({ type: fieldType, selector: fieldSelector, value: fieldValue === "checked" });
    } else if (fieldType === "radio") {
      const valueType = ["value", "text", "number"].includes($(this).find(".field-value-type").val())
        ? $(this).find(".field-value-type").val()
        : "value";
      pageData.values.push({ type: fieldType, selector: fieldSelector, valueType, value: fieldValue });
    } else {
      pageData.values.push({ type: fieldType, selector: fieldSelector, value: fieldValue });
    }
  });

  return pageData;
}

function addActionSetField(field) {
  const fieldType = ["select", "toggle", "radio", "click", "pause"].includes(field?.type) ? field.type : "textbox";
  const templateId = fieldType === "select" ? "selectFieldTemplate" : fieldType === "toggle" ? "toggleFieldTemplate" : fieldType === "radio" ? "radioFieldTemplate" : fieldType === "click" ? "clickFieldTemplate" : fieldType === "pause" ? "pauseFieldTemplate" : "fieldTemplate";
  const template = document.getElementById(templateId);
  const fieldsContainer = document.getElementById("fieldsContainer");
  if (!template || !fieldsContainer) {
    return;
  }

  const clone = template.firstElementChild.cloneNode(true);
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
    const valueType = ["value", "text", "number"].includes(field?.valueType) ? field.valueType : "value";
    clone.querySelector(".field-value-type").value = valueType;
  } else if (fieldType === "radio") {
    const valueType = ["value", "text", "number"].includes(field?.valueType) ? field.valueType : "value";
    clone.querySelector(".field-value-type").value = valueType;
  } else if (fieldType === "toggle") {
    clone.querySelector(".field-value").value = field?.value === true ? "checked" : "unchecked";
  }

  fieldsContainer.appendChild(clone);
  updateActionSetFieldNumbers();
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
  await loadFieldValueOptions(valueControl);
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
    loadFieldValueOptions(valueControl);
  }
}

function closeFieldValueOptions(valueControl) {
  valueControl.classList.remove("is-open");
  valueControl.querySelector(".field-value-options").hidden = true;
  const toggle = valueControl.querySelector(".field-value-toggle");
  toggle.setAttribute("aria-expanded", "false");
  toggle.querySelector("i").classList.replace("bi-chevron-up", "bi-chevron-down");
}

function populateActionSetForm(item) {
  $("#txtActionSetId").val(item.id || "");
  $("#txtSetName").val(item.name || "");
  $("#chbxIsPinned").prop("checked", Boolean(item.isPinned));

  const urlPathControl = document.getElementById("urlPathControl") || null;
  urlPathControl?.setVal(item.pageUrl || "", item.pageSelector || "full-url");
  
  const values = item?.values;
  if (!!values && Array.isArray(values)) {
    values.forEach((item) => {
      addActionSetField({
        ...item,
        type: ["select", "toggle", "radio", "click", "pause"].includes(item?.type) ? item.type : "textbox"
      });
    });
  }
}

function clearActionSetDetails() {
    $("#txtActionSetId").val("");
    $("#txtSetName").val("");
    $("#chbxIsPinned").prop("checked", false);
    $("#fieldsContainer").empty();
}
