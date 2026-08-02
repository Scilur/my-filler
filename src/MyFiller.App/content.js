// Listen for incoming messages from popup.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  
  if (message.action === "FILL_FORM_BEGIN") {
    const values = message.payload; // This is our ["Alice Smith", "alice@example.com", ...]
    
    $("#UserName").val(values.username);
    $("#Password").val(values.password);

    // Send a confirmation acknowledgment back to popup.js
    sendResponse({ status: "Success!" });
  }
  
  return true; // Keeps the messaging channel open for asynchronous responses
});