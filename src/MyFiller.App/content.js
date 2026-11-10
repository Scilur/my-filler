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

    const errors = [];
    values.forEach((item) => {
      const { selector, value } = item;
      if (item.type === "select") {
        const error = setSelectValue(selector, item.valueType, value);
        if (error) {
          errors.push(error);
        }
      } else {
        $(selector).val(value);
      }
    });

    sendResponse({
      status: errors.length ? `Unable to set select value: ${errors.join("; ")}` : "Success!"
    });
  }
  
  return true; // Keeps the messaging channel open for asynchronous responses
});

function setSelectValue(selector, valueType, value) {
  if (!["value", "text", "number"].includes(valueType)) {
    return `invalid option match type "${valueType}"`;
  }

  const targets = $(selector);
  if (targets.length === 0) {
    return `no element matched "${selector}"`;
  }

  let error = null;
  targets.each(function() {
    if (this.tagName !== "SELECT") {
      error = `element matched by "${selector}" is not a select`;
      return;
    }

    const options = Array.from(this.options);
    let optionIndex = -1;

    if (valueType === "number") {
      const numberText = String(value ?? "").trim();
      const optionNumber = Number(numberText);
      if (!/^[1-9]\d*$/.test(numberText) || !Number.isSafeInteger(optionNumber) || optionNumber > options.length) {
        error = `option number "${numberText}" is outside 1-${options.length}`;
        return;
      }
      optionIndex = optionNumber - 1;
    } else if (valueType === "text") {
      optionIndex = options.findIndex(option => option.text === String(value ?? ""));
    } else {
      optionIndex = options.findIndex(option => option.value === String(value ?? ""));
    }

    if (optionIndex === -1) {
      error = `no option matched ${valueType === "text" ? "text" : "value"} "${value}"`;
      return;
    }

    this.selectedIndex = optionIndex;
    this.dispatchEvent(new Event("input", { bubbles: true }));
    this.dispatchEvent(new Event("change", { bubbles: true }));
  });

  return error;
}