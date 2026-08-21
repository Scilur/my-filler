const LOGIN_PAGE_ACCOUNT = "LOGIN_PAGE_ACCOUNT";
const MAIN_PAGE_ACCOUNT = "MAIN_PAGE_ACCOUNT";


function updatePathSelectorLabel() {
  const selectedValue = $('input[name="pageSelector"]:checked').val() || "full-url";
  var currentUrl = $("#txtPathSelector").val() || "";
  
  if (!currentUrl) {
    $("#lblPathSelector").text("");
  } else {
    var pathSelector = DRE.UrlUtils.buildPathSelector(currentUrl, selectedValue);
    $("#lblPathSelector").text(pathSelector);
  }  
}

let tableShowAll = null;



$(document).ready(async function() {
  $("#divActionSetValuess").hide();
  $("#btnSetValuesCancel").hide();

  $("#divShowAll").hide();
  $("#btnShowAllCancel").hide();

  updatePathSelectorLabel();


  // requestAnimationFrame(() => {
  // });


  $("#btnGetCurrentUrl").on("click", async function(e) {
    e.preventDefault();
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const [tab] = tabs || [];
    if (!!tab?.url) {
      $("#txtPathSelector").val(tab.url || "");
    }
    updatePathSelectorLabel();
  });


  $("input[name='pageSelector']").on("change", function() {
    updatePathSelectorLabel();
  });
  
  $("#btnSetValues").on("click", function(e) {
    e.preventDefault();

    $("#actionSetDetails").hide();

    clearActionSetDetails();

    populateActionSetDetails(null);
  });


  $("#btnActionSetCancel").on("click", function(e) {
    e.preventDefault();
    $("#fieldsContainer").empty();
    $("#divActionSetValuess").hide();
    $("#btnActionSetCancel").hide();
    $("#btnSetValues").show();
  });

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
    $("#divActionSetValuess").hide();
    $("#btnActionSetCancel").hide();
    $("#btnSetValues").show();
  });

  $("#btnActionSetCancel").on("click", async function(e) {
    e.preventDefault();
    $("#txtActionSetId").val("");
    $("#fieldsContainer").empty();
    $("#divActionSetValuess").hide();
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

  $("#btnShowAll").on("click", async function(e) {
    e.preventDefault();
    $("#btnShowAll").hide();
    $("#btnShowAllCancel").show();
    $("#divShowAll").show();

    tableShowAll = await initTable("#tableAll");
  });

  
  

  $("#btnShowAllCancel").on("click", function(e) {
    e.preventDefault();
    $(this).hide();
    $("#btnShowAll").show();
    $("#divShowAll").hide();

  });


  $("#btnAddActionSet").on("click", function(e) {
    e.preventDefault();
    beginAddActionSet();
  });


});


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
    isFavorite: (item.isFavorite || false) ? "Yes" : "No", 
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
      field: "isFavorite",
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
  if (!rowData.isFavorite || rowData.isFavorite === "No") {
    buttons += `<button class="btn btn-sm btn-warning btn-pin"    title="Pin"   ><i class="bi bi-pin-angle-fill"></i></button>`;
  }
  if (rowData.isFavorite && rowData.isFavorite === "Yes") {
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

  $("#divActionSetValuess").show();
  $("#btnActionSetValuesCancel").show();
  $("#btnActionSetValues").hide();
}

function readActionSetFromForm() {
  var pageData = {
    id: $("#txtActionSetId").val() || crypto.randomUUID(),
    isFavorite: $("#chbxIsFavorite").is(":checked"),
    name: $("#txtSetName").val() || "",
    pageSelector: $('input[name="pageSelector"]:checked').val() || "full-url",
    pageUrl: $("#txtPathSelector").val() || "",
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
  $("#txtPathSelector").val(item.pageUrl || "");
  $("#txtSetName").val(item.name || "");
  $("#chbxIsFavorite").prop("checked", Boolean(item.isFavorite));

  const selectedPageSelector = item.pageSelector || "full-url";
  const radioToCheck = $(`input[name='pageSelector'][value='${selectedPageSelector}']`);
  if (radioToCheck.length > 0) {
    radioToCheck.prop("checked", true);
    updatePathSelectorLabel();
  }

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
    $("#chbxIsFavorite").prop("checked", false);
    $("#fieldsContainer").empty();
}
