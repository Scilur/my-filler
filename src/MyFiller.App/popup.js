// Helper to get the domain or full URL as a storage key
function getUrlKey(url) {
  try {
    return new URL(url).hostname; // Saves data per domain (e.g., example.com)
  } catch (e) {
    return url;
  }
}

// Optional: Button to quickly save dummy data into memory for testing the current site
document.getElementById('saveMockData').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return;

  const key = getUrlKey(tab.url);
  
  // Example dummy sequence: first text field gets "John Doe", second gets "john@example.com"
  const mockData = ["John Doe", "john@example.com", "My Secret Note"];
  
  await chrome.storage.local.set({ [key]: mockData });
  document.getElementById('status').innerText = "Saved mock list for this domain!";
});

// Main logic to execute autofill
document.getElementById('autofillBtn').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return;

  const key = getUrlKey(tab.url);
  
  // Pull values from storage
  chrome.storage.local.get([key], (result) => {
    const savedValues = result[key];
    
    if (!savedValues || savedValues.length === 0) {
      document.getElementById('status').innerText = "No data found for this URL.";
      return;
    }

    // Pass retrieved storage values into the webpage content script
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: fillFormFields,
      args: [savedValues]
    });
    
    document.getElementById('status').innerText = "Autofill triggered!";
  });
});

// This function runs directly inside the web page environment
function fillFormFields(valuesArray) {
  // Select visible textual input fields on the page
  const inputs = document.querySelectorAll('input[type="text"], input:not([type]), textarea');
  
  // Map the array elements sequentially to available fields
  valuesArray.forEach((value, index) => {
    if (inputs[index]) {
      inputs[index].value = value;
      // Dispatch events so modern frameworks (React, Vue) notice the text change
      inputs[index].dispatchEvent(new Event('input', { bubbles: true }));
      inputs[index].dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
}
