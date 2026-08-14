const LOGIN_PAGE_ACCOUNT = "LOGIN_PAGE_ACCOUNT";
const MAIN_PAGE_ACCOUNT = "MAIN_PAGE_ACCOUNT";


function updatePathSelectorLabel() {
  const selectedValue = $('input[name="pageSelector"]:checked').val() || "full-url";
  var currentUrl = $("#txtPathSelector").val() || "";
  
  if (!currentUrl) {
    $("#lblPathSelector").text("");
  } else {
    var pathSelector = buildPathSelector(currentUrl, selectedValue);
    $("#lblPathSelector").text(pathSelector);
  }  
}

$(document).ready(function() {
  $("#divSetValuess").hide();
  $("#btnSetValuesCancel").hide();

  $("#divShowAll").hide();
  $("#btnShowAllCancel").hide();

  updatePathSelectorLabel();


  // requestAnimationFrame(() => {
  // });


  $("#btnGetCurrentUrl").on("click", function(e) {
    e.preventDefault();
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const [tab] = tabs || [];
      if (!!tab?.url) {
        $("#txtPathSelector").val(tab.url || "");
      }
      updatePathSelectorLabel();
    });
  });


  $("input[name='pageSelector']").on("change", function() {
    updatePathSelectorLabel();
  });
  
  $("#btnSetValues").on("click", function(e) {
    e.preventDefault();

    $("#pageSetDetails").hide();

    clearPageSetDetails();

    populatePageSetDetails(null, function () {
      $("#pageSetDetails").show();
    
      $("#divSetValuess").show();
      $("#btnSetValuesCancel").show();
      $("#btnSetValues").hide();
    });
  });


  $("#btnSetValuesCancel").on("click", function(e) {
    e.preventDefault();
    $("#fieldsContainer").empty();
    $("#divSetValuess").hide();
    $("#btnSetValuesCancel").hide();
    $("#btnSetValues").show();
  });

  $("#btnClearValues").on("click", function(e) {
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

  $("#btnSaveValues").on("click", async function(e) {
    e.preventDefault();

    $("#status").text("Page data is saving...");

    var pageData = {
      id: $("#txtPageSetId").val() || crypto.randomUUID(),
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

    chrome.storage.local.get([MAIN_PAGE_ACCOUNT], (result) => {
      const storedValue = result[MAIN_PAGE_ACCOUNT];
      let fullData = Array.isArray(storedValue) ? storedValue : [];

      //fullData = fullData.filter(item => buildPathSelector(item.pageUrl, item.pageSelector) !== buildPathSelector(pageData.pageUrl, pageData.pageSelector));
      fullData = fullData.filter(item => item.id !== pageData.id);
      fullData.push(pageData);

      chrome.storage.local.set({ [MAIN_PAGE_ACCOUNT]: fullData }, function() {
        $("#status").text("Page data saved successfully.");

        $("#fieldsContainer").empty();

        $("#divSetValuess").hide();

        $("#btnSetValuesCancel").hide();
        $("#btnSetValues").show();

        const all = fullData.map(item => ({
          id: item.id,
          name: item.name || "",
          isFavorite: (item.isFavorite || false) ? "Yes" : "No", 
          data: item
        }));

        tableShowAll.setData(all);

      });
    });

  });

  $("#btnCancelValues").on("click", async function(e) {
    e.preventDefault();
    $("#txtPageSetId").val("");
    $("#fieldsContainer").empty();
    $("#divSetValuess").hide();
    $("#btnSetValuesCancel").hide();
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
    // ------------------------------

    // 2. Fetch data from storage for this specific website domain
    chrome.storage.local.get([LOGIN_PAGE_ACCOUNT], (result) => {
      console.log("Retrieved result: ", result);

      const dataToFill = result[LOGIN_PAGE_ACCOUNT];
      console.log("Retrieved data for autofill:", dataToFill);

      if (!dataToFill) {
        document.getElementById('status').innerText = "No data found.";
        return;
      }

      // 3. Send a message containing the data directly to content.js running inside the tab
      chrome.tabs.sendMessage(tab.id, { action: "FILL_FORM_BEGIN", payload: dataToFill }, (response) => {
        // Handle potential response or check for errors (e.g. if page hasn't finished loading)
        if (chrome.runtime.lastError) {
          document.getElementById('status').innerText = "Error: Refresh the page.";
        } else {
          document.getElementById('status').innerText = response?.status || "Done!";
        }
      });
    });
  });

  $('#btnSendStoredData').on('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab?.url) return;

    chrome.storage.local.get([MAIN_PAGE_ACCOUNT], (result) => {
      console.log("Retrieved result: ", result);

      const dataToFill = result[MAIN_PAGE_ACCOUNT];
      console.log("Retrieved data for autofill:", dataToFill);

      if (!dataToFill) {
        document.getElementById('status').innerText = "No data found.";
        return;
      }

      chrome.tabs.sendMessage(tab.id, { action: "FILL_STORED_DATA_BEGIN", payload: dataToFill }, (response) => {
        // Handle potential response or check for errors (e.g. if page hasn't finished loading)
        if (chrome.runtime.lastError) {
          document.getElementById('status').innerText = "Error: Refresh the page.";
        } else {
          document.getElementById('status').innerText = response?.status || "Done!";
        }
      });
    });
  });



  $("#btnShowAll").on("click", function(e) {
    e.preventDefault();
    $(this).hide();
    $("#btnShowAllCancel").show();
    $("#divShowAll").show();

    chrome.storage.local.get([MAIN_PAGE_ACCOUNT], (result) => {
      const fullData = result[MAIN_PAGE_ACCOUNT];

      if (!!fullData && Array.isArray(fullData)) {
        const all = fullData.map(item => ({
          id: item.id,
          name: item.name || "",
          isFavorite: (item.isFavorite || false) ? "Yes" : "No", 
          data: item
        }));

        tableShowAll = new Tabulator("#tableAll", {
          data: all,
          layout: "fitColumns",
          columns: [
            { 
              title: "Name", 
              field: "name",
              resizable:true },
            { 
              title: "Pinned", 
              field: "isFavorite",
              width: 70,
              resizable:false },
            {
              title: "Action",
              width: 120,
              resizable:false,
              formatter: function (cell, formatterParams, onRendered) {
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
              },
              cellClick: function (e, cell) {
                const row = cell.getRow();
                const item = row.getData();
                const data = item.data;

                if ($(e.target.closest("button")).hasClass("btn-edit")) {
                  console.log("Edit", data);
                  beginEditPageSet(data);
                }

                if ($(e.target.closest("button")).hasClass("btn-pin")) {
                  console.log("Pin", data);
                  pinPageSet(data);
                }

                if ($(e.target.closest("button")).hasClass("btn-unpin")) {
                  console.log("UnPin", data);
                  unpinPageSet(data);
                }

                if ($(e.target.closest("button")).hasClass("btn-delete")) {
                  console.log("Delete", data);
                  deletePageSet(data);
                }
              }
            }
          ]
        });
      }
    });

  });

  $("#btnShowAllCancel").on("click", function(e) {
    e.preventDefault();
    $(this).hide();
    $("#btnShowAll").show();
    $("#divShowAll").hide();

  });


  $("#btnAddPageSet").on("click", function(e) {
    e.preventDefault();
    beginAddPageSet();
  });


});


let tableShowAll = null;


function beginAddPageSet() {
  clearPageSetDetails();

  populatePageSetDetails(null, function () {
    $("#pageSetDetails").show();
  
    $("#divSetValuess").show();
    $("#btnSetValuesCancel").show();
    $("#btnSetValues").hide();
  });
}

function beginEditPageSet(pageSet) {
  clearPageSetDetails();

  populatePageSetDetails(pageSet.id, function () {
    $("#pageSetDetails").show();
  
    $("#divSetValuess").show();
    $("#btnSetValuesCancel").show();
    $("#btnSetValues").hide();
  });
}

function pinPageSet(pageSet) {
  chrome.storage.local.get([MAIN_PAGE_ACCOUNT], (result) => {
    const fullData = result[MAIN_PAGE_ACCOUNT];

    if (!!fullData && Array.isArray(fullData)) {
      const index = fullData.findIndex(item => item.id === pageSet.id);
      if (index !== -1) {
        fullData[index].isFavorite = true; // !fullData[index].isFavorite;
        chrome.storage.local.set({ [MAIN_PAGE_ACCOUNT]: fullData }, function() {
          console.log("Page set updated successfully.");

          // const row = cell.getRow();
          // row.update({ name: "Новое имя", isFavorite: "Yes" });

          const all = fullData.map(item => ({
            id: item.id,
            name: item.name || "",
            isFavorite: (item.isFavorite || false) ? "Yes" : "No", 
            data: item
          }));

          tableShowAll.setData(all);
          //tableShowAll.replaceData(nextRows);
          //tableShowAll.redraw()
        });
      }
    }
  });
}

function unpinPageSet(pageSet) {
  chrome.storage.local.get([MAIN_PAGE_ACCOUNT], (result) => {
    const fullData = result[MAIN_PAGE_ACCOUNT];

    if (!!fullData && Array.isArray(fullData)) {
      const index = fullData.findIndex(item => item.id === pageSet.id);
      if (index !== -1) {
        fullData[index].isFavorite = false; //!fullData[index].isFavorite;
        chrome.storage.local.set({ [MAIN_PAGE_ACCOUNT]: fullData }, function() {
          console.log("Page set updated successfully.");

          // const row = cell.getRow();
          // row.update({ name: "Новое имя", isFavorite: "Yes" });

          const all = fullData.map(item => ({
            id: item.id,
            name: item.name || "",
            isFavorite: (item.isFavorite || false) ? "Yes" : "No", 
            data: item
          }));

          tableShowAll.setData(all);
          //tableShowAll.replaceData(nextRows);
          //tableShowAll.redraw()
        });
      }
    }
  });
}

function deletePageSet(pageSet) {
  chrome.storage.local.get([MAIN_PAGE_ACCOUNT], (result) => {
    let fullData = result[MAIN_PAGE_ACCOUNT];

    if (!!fullData && Array.isArray(fullData)) {
      fullData = fullData.filter(item => item.id !== pageSet.id);

      chrome.storage.local.set({ [MAIN_PAGE_ACCOUNT]: fullData }, function() {
        console.log("Page set updated successfully.");

        const all = fullData.map(item => ({
          id: item.id,
          name: item.name || "",
          isFavorite: (item.isFavorite || false) ? "Yes" : "No", 
          data: item
        }));

        tableShowAll.setData(all);
      });

    }
  });
}





function populatePageSetDetails(pageSetId, onComplete) {

  chrome.storage.local.get([MAIN_PAGE_ACCOUNT], (result) => {
    const fullData = result[MAIN_PAGE_ACCOUNT];

    let dataToFill = null;
    if (!!pageSetId) {
      dataToFill = fullData?.find(item => item.id === pageSetId);
    } else {
      dataToFill = {
        id: crypto.randomUUID(),
        isFavorite: false,
        name: "",
        pageUrl: "",
        pageSelector: "full-url",
        values: []
      };
      // const urlTypes = ["full-url", "url-only", "domain-only"];
      // if (!!fullData && Array.isArray(fullData)) {
      //   for (const urlType of urlTypes) {
      //     const matchingData = fullData?.filter(item => buildPathSelector(item.pageUrl, item.pageSelector) === buildPathSelector(currentUrl, urlType));
      //     if (!!matchingData && Array.isArray(matchingData) && matchingData.length > 0) {
      //       dataToFill = matchingData[0];
      //       break;
      //     }
      //   }
      // }
    }

    if (!!dataToFill) {
      $("#txtPathSelector").val(dataToFill.pageUrl || "");
      $("#txtPageSetId").val(dataToFill.id || "");
      $("#txtSetName").val(dataToFill.name || "");
      $("#chbxIsFavorite").prop("checked", Boolean(dataToFill.isFavorite));

      const selectedPageSelector = dataToFill.pageSelector || "full-url";
      const radioToCheck = $(`input[name='pageSelector'][value='${selectedPageSelector}']`);
      if (radioToCheck.length > 0) {
        radioToCheck.prop("checked", true);
        updatePathSelectorLabel();
      }

      const values = dataToFill?.values;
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

      if (onComplete) {
        onComplete();
      }
    }
  });
  
}

function clearPageSetDetails() {
    $("#txtPageSetId").val("");
    $("#txtSetName").val("");
    $("#chbxIsFavorite").prop("checked", false);
    $("#fieldsContainer").empty();
}
