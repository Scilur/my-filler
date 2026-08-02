// Listen for incoming messages from popup.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  
  if (message.action === "FILL_FORM_BEGIN") {
    const values = message.payload; // This is our ["Alice Smith", "alice@example.com", ...]
    
    $("#UserName").val(values.username);
    $("#Password").val(values.password);

    // Find all typical text inputs and textareas on the webpage
    //const targetFields = document.querySelectorAll('input[type="text"], input:not([type]), textarea');

    // // Loop through the fields and match them sequentially with our data array
    // valuesArray.forEach((textValue, index) => {
    //   if (targetFields[index]) {
    //     targetFields[index].value = textValue;
        
    //     // Force the webpage to acknowledge the typed text (crucial for modern framework sites)
    //     targetFields[index].dispatchEvent(new Event('input', { bubbles: true }));
    //     targetFields[index].dispatchEvent(new Event('change', { bubbles: true }));
    //   }
    // });

    // Send a confirmation acknowledgment back to popup.js
    sendResponse({ status: "Success!" });
  }
  
  return true; // Keeps the messaging channel open for asynchronous responses
});