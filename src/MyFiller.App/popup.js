const LOGIN_PAGE_ACCOUNT = "LOGIN_PAGE_ACCOUNT";
const MAIN_PAGE_ACCOUNT = "MAIN_PAGE_ACCOUNT";


let tableShowAll = null;



$(document).ready(async function() {
  const btnManageActionSets = $('#btnManageActionSets')[0];
  btnManageActionSets.onClick("show", function() {
    showManageActionSets();
  });
  btnManageActionSets.onClick("hide", function() {
    hideManageActionSets();
  });


  $("#divActionSetDetails").hide();

  $("#divManageActionSets").hide();
  

  $("#btnClearActionSet").on("click", function(e) {
    e.preventDefault();
    $("#fieldsContainer").empty();
  });

  $("#btnAddField").on("click", function(e) {
    e.preventDefault();
    const template = document.getElementById("fieldTemplate");
    if (!template) {
      return;
    }

    const clone = template.firstElementChild.cloneNode(true);
    const fieldsContainer = document.getElementById("fieldsContainer");

    if (fieldsContainer) {
      fieldsContainer.appendChild(clone);
    }
  });

  $("#btnSaveActionSet").on("click", async function(e) {
    e.preventDefault();

    var pageData = readActionSetFromForm();
    await DRE.ActionSetRepository.upsert(pageData);
    
    updateGrid(tableShowAll);

    $("#fieldsContainer").empty();
    $("#divActionSetDetails").hide();
    $("#btnActionSetCancel").hide();
    $("#btnSetValues").show();
  });

  $("#btnActionSetCancel").on("click", async function(e) {
    e.preventDefault();
    $("#txtActionSetId").val("");
    $("#fieldsContainer").empty();
    $("#divActionSetDetails").hide();
    $("#btnActionSetCancel").hide();
    $("#btnSetValues").show();
  });

  $("#fieldsContainer").on("click", ".btn-remove-field", function(e) {
    e.preventDefault();
    $(this).closest(".frm-field").remove();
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
      document.getElementById('status').innerText = "No data found.";
      return;
    }

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: "FILL_STORED_DATA_BEGIN", payload: dataToFill });
      document.getElementById('status').innerText = response?.status || "Done!";
    } catch (error) {
      document.getElementById('status').innerText = "Error: Refresh the page.";
    }
  });

  


  $("#btnAddActionSet").on("click", function(e) {
    e.preventDefault();
    beginAddActionSet();
  });


  //// session save/load buttons
  $("#btnSaveSession").on("click", async function(e) {
    e.preventDefault();

    try {
      const sessionData = await getSessionData();
      await DRE.SessionRepository.save(sessionData);
      alert("Session saved successfully!");
    } catch (error) {
      alert(`Could not save session: ${error.message}`);
    }
  });

  $("#btnRestoreSession").on("click", async function(e) {
    e.preventDefault();
    try {
      const sessionData = await DRE.SessionRepository.load();
      await setSessionData(sessionData);
      alert("Session restored successfully!");
    } catch (error) {
      alert(`Could not restore session: ${error.message}`);
    }
  });


});


// Read session data from the form
async function getSessionData() {
  // [{windowId: 1, tabs: [{url: "https://example.com", title: "Example"}, {url: "https://example2.com", title: "Example 2"}]}]
  const hasTabsPermission = await chrome.permissions.contains({ permissions: ["tabs"] });
  if (!hasTabsPermission) {
    throw new Error('Chrome has not granted the "tabs" permission. Reload the extension at chrome://extensions and make sure it is loaded from src/MyFiller.App.');
  }

  const windows = await chrome.windows.getAll();

  return Promise.all(windows.map(async (window) => {
    const tabs = await chrome.tabs.query({ windowId: window.id });

    return {
      windowId: window.id,
      tabs: tabs.map((tab) => ({
        url: tab.url,
        title: tab.title
      }))
    };
  }));
}

async function setSessionData(sessionData) {
  if (!Array.isArray(sessionData)) {
    throw new Error("Session data must be an array.");
  }

  const sessionUrls = sessionData.map((session) => {
    if (!Array.isArray(session.tabs)) {
      throw new Error("Each session must contain a tabs array.");
    }

    return session.tabs.map((tab) => {
      if (typeof tab.url !== "string" || tab.url.length === 0) {
        throw new Error("Each saved tab must contain a URL.");
      }

      return tab.url;
    });
  });

  for (const urls of sessionUrls) {
    await chrome.windows.create(urls.length > 0 ? { url: urls } : {});
  }
}


async function showManageActionSets() {
  tableShowAll = await initTable("#tableAll");
  $("#divManageActionSets").show();
}

async function hideManageActionSets() {
  $("#divManage44ActionSets").hide();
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
    isPinned: (item.isPinned || false) ? "Yes" : "No", 
    data: item
  };
}

function buildColumnsDefinition() {
  return [{ 
      title: "Name", 
      field: "name",
      resizable:true
    }, { 
      title: "Pinned", 
      field: "isPinned",
      width: 70,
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
  // const items = rowData.tags || [];
  // const firstItem = items[0];
  // const currentRow = cell.getRow().getData();
  // const currentValue = currentRow.someArrayField[index];

  let buttons = ``;
  buttons += `<button class="btn btn-sm btn-primary btn-edit"   title="Edit"  ><i class="bi bi-pencil-square"></i></button>`;
  if (!rowData.isPinned || rowData.isPinned === "No") {
    buttons += `<button class="btn btn-sm btn-warning btn-pin"    title="Pin"   ><i class="bi bi-pin-angle-fill"></i></button>`;
  }
  if (rowData.isPinned && rowData.isPinned === "Yes") {
    buttons += `<button class="btn btn-sm btn-warning btn-unpin"  title="UnPin" ><i class="bi bi-pin-angle"></i></button>`;
  }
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
    const fieldSelector = $(this).find("#fieldSelector").val();
    const fieldValue = $(this).find("#fieldValue").val();
    pageData.values.push({ selector: fieldSelector, value: fieldValue });
  });

  return pageData;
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
      const { selector, value } = item;
      const template = document.getElementById("fieldTemplate");
      const fieldsContainer = document.getElementById("fieldsContainer");

      if (!!template && !!fieldsContainer) {
        const clone = template.firstElementChild.cloneNode(true);
        const fieldSelector = clone.querySelector("#fieldSelector");
        const fieldValue = clone.querySelector("#fieldValue");

        if (fieldSelector) {
          fieldSelector.value = selector || "";
        }

        if (fieldValue) {
          fieldValue.value = value || "";
        }

        fieldsContainer.appendChild(clone);
      }
    });
  }
}

function clearActionSetDetails() {
    $("#txtActionSetId").val("");
    $("#txtSetName").val("");
    $("#chbxIsPinned").prop("checked", false);
    $("#fieldsContainer").empty();
}
