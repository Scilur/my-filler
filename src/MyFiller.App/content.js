// Listen for incoming messages from popup.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  
  if (message.action === "FILL_FORM_BEGIN") {
    const values = message.payload;
    
    $("#UserName").val(values.username);
    $("#Password").val(values.password);

    sendResponse({ status: "Success!" });
  } else if (message.action === "FILL_STORED_DATA_BEGIN") {
    const values = message.payload?.values;

    if (!values || !Array.isArray(values)) {
      sendResponse({ status: "No stored data found." });
      return;
    }

    values.forEach((item) => {
      const { selector, value } = item;
      $(selector).$val(value);
    });

    sendResponse({ status: "Success!" });
  }
  
  return true; // Keeps the messaging channel open for asynchronous responses
});