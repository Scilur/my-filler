const LOGIN_PAGE_ACCOUNT = "LOGIN_PAGE_ACCOUNT";

$(document).ready(async function() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!!tab?.url) {
    document.getElementById('current-url').innerText = tab.url;
  }

  $("#divSetValuess").hide();

  $("#btnSetValues").on("click", function(e) {
    e.preventDefault();
    $("#divSetValuess").show();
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
    $("#divSetValuess").hide();
  });

  $("#btnCancelValues").on("click", async function(e) {
    e.preventDefault();
    $("#divSetValuess").hide();
  });

  $(document).on("click", "#btnRemoveField", function(e) {
    e.preventDefault();
    $(this).closest(".frm-field").remove();
  });
});


// document.getElementById('sendDataBtn').addEventListener('click', async () => {
//   const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
//   if (!tab?.id || !tab?.url) return;

//   const data = {"username": "dreznik@input1.com", "password": "Access11"};
//   await chrome.storage.local.set({ [LOGIN_PAGE_ACCOUNT]: data });
//   document.getElementById('status').innerText = "Data saved!";
//   // ------------------------------

//   // 2. Fetch data from storage for this specific website domain
//   chrome.storage.local.get([LOGIN_PAGE_ACCOUNT], (result) => {
//     console.log("Retrieved result: ", result);

//     const dataToFill = result[LOGIN_PAGE_ACCOUNT];
//     console.log("Retrieved data for autofill:", dataToFill);

//     if (!dataToFill) {
//       document.getElementById('status').innerText = "No data found.";
//       return;
//     }

//     // 3. Send a message containing the data directly to content.js running inside the tab
//     chrome.tabs.sendMessage(tab.id, { action: "FILL_FORM_BEGIN", payload: dataToFill }, (response) => {
//       // Handle potential response or check for errors (e.g. if page hasn't finished loading)
//       if (chrome.runtime.lastError) {
//         document.getElementById('status').innerText = "Error: Refresh the page.";
//       } else {
//         document.getElementById('status').innerText = response?.status || "Done!";
//       }
//     });
//   });
// });





// // Helper to get the domain or full URL as a storage key
// function getUrlKey(url) {
//   try {
//     return new URL(url).hostname; // Saves data per domain (e.g., example.com)
//   } catch (e) {
//     return url;
//   }
// }

// // Optional: Button to quickly save dummy data into memory for testing the current site
// document.getElementById('saveMockData').addEventListener('click', async () => {
//   const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
//   if (!tab?.url) return;

//   const key = getUrlKey(tab.url);
  
//   // Example dummy sequence: first text field gets "John Doe", second gets "john@example.com"
//   const mockData = ["John Doe", "john@example.com", "My Secret Note"];
  
//   await chrome.storage.local.set({ [key]: mockData });
//   document.getElementById('status').innerText = "Saved mock list for this domain!";
// });

// // Main logic to execute autofill
// document.getElementById('autofillBtn').addEventListener('click', async () => {
//   const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
//   if (!tab?.url) return;

//   const key = getUrlKey(tab.url);
  
//   // Pull values from storage
//   chrome.storage.local.get([key], (result) => {
//     const savedValues = result[key];
    
//     if (!savedValues || savedValues.length === 0) {
//       document.getElementById('status').innerText = "No data found for this URL.";
//       return;
//     }

//     // Pass retrieved storage values into the webpage content script
//     chrome.scripting.executeScript({
//       target: { tabId: tab.id },
//       func: fillFormFields,
//       args: [savedValues]
//     });
    
//     document.getElementById('status').innerText = "Autofill triggered!";
//   });
// });

// // This function runs directly inside the web page environment
// function fillFormFields(valuesArray) {
//   // Select visible textual input fields on the page
//   const inputs = document.querySelectorAll('input[type="text"], input:not([type]), textarea');
  
//   // Map the array elements sequentially to available fields
//   valuesArray.forEach((value, index) => {
//     if (inputs[index]) {
//       inputs[index].value = value;
//       // Dispatch events so modern frameworks (React, Vue) notice the text change
//       inputs[index].dispatchEvent(new Event('input', { bubbles: true }));
//       inputs[index].dispatchEvent(new Event('change', { bubbles: true }));
//     }
//   });
// }
