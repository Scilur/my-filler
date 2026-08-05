const LOGIN_PAGE_ACCOUNT = "LOGIN_PAGE_ACCOUNT";
const MAIN_PAGE_ACCOUNT = "MAIN_PAGE_ACCOUNT";

let currentUrl = null;

function urlWithoutProtocol(url) {
  return url.replace(/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//, "");
}

function getFullUrl(url) {
  return urlWithoutProtocol(url);
}

function getUrlOnly(url) {
  const parsedUrl = new URL(url);
  const hostPart = parsedUrl.host || parsedUrl.hostname || "";
  return `${hostPart}${parsedUrl.pathname}`;
}

function getDomainOnly(url) {
  const parsedUrl = new URL(url);
  const hostPart = parsedUrl.host || parsedUrl.hostname || "";
  return hostPart;
}

function updatePathSelectorLabel() {
  const selectedValue = $('input[name="pageSelector"]:checked').val() || "full-url";
  const labelElement = document.getElementById("lblPathSelector");

  if (!labelElement) {
    return;
  }

  if (!currentUrl) {
    labelElement.textContent = "";
    return;
  }

  try {
    switch (selectedValue) {
      case "full-url":
        labelElement.textContent = getFullUrl(currentUrl);
        break;
      case "url-only":
        labelElement.textContent = getUrlOnly(currentUrl);
        break;
      case "domain-only":
        labelElement.textContent = getDomainOnly(currentUrl);
        break;
      default:
        labelElement.textContent = urlWithoutProtocol(currentUrl);
        break;
    }
  } catch (error) {
    labelElement.textContent = urlWithoutProtocol(currentUrl);
  }
}

$(document).ready(function() {
  $("#divSetValuess").hide();
  $("#btnSetValuesCancel").hide();
  updatePathSelectorLabel();


  requestAnimationFrame(() => {
  });


  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const [tab] = tabs || [];
    if (!!tab?.url) {
      currentUrl = tab.url;
    }
    updatePathSelectorLabel();
  });

  $("input[name='pageSelector']").on("change", function() {
    updatePathSelectorLabel();
  });
  
  $("#btnSetValues").on("click", function(e) {
    e.preventDefault();

    $("#fieldsContainer").empty();

    chrome.storage.local.get([MAIN_PAGE_ACCOUNT], (result) => {
      const dataToFill = result[MAIN_PAGE_ACCOUNT];

      if (!!dataToFill) {
        var values = dataToFill?.values;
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
    });

    $("#divSetValuess").show();
    $("#btnSetValuesCancel").show();
    $("#btnSetValues").hide();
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

    var pageData = {
      values: []
    };
    $("#fieldsContainer").find(".frm-field").each(function() {
      const fieldSelector = $(this).find("#fieldSelector").val();
      const fieldValue = $(this).find("#fieldValue").val();
      pageData.values.push({ selector: fieldSelector, value: fieldValue });
    });

    //$("#status").text(JSON.stringify(pageData));
    $("#status").text("Page data is saving...");
    chrome.storage.local.set({ [MAIN_PAGE_ACCOUNT]: pageData }, function() {
      $("#status").text("Page data saved successfully.");
    });

    $("#fieldsContainer").empty();

    $("#divSetValuess").hide();

    $("#btnSetValuesCancel").hide();
    $("#btnSetValues").show();
  });

  $("#btnCancelValues").on("click", async function(e) {
    e.preventDefault();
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

});

