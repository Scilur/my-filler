let demoTabId;

chrome.tabs.getCurrent(tab => {
  demoTabId = tab?.id;
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "GET_DEMO_FIELD_VALUE_OPTIONS" && message.tabId === demoTabId) {
    sendResponse({ options: getFieldValueOptions(message.selector, message.inputType) });
    return false;
  }

  if (message.action !== "GET_DEMO_SELECTOR_OPTIONS" || message.tabId !== demoTabId) {
    return false;
  }

  const selectorsByType = {
    textbox: 'input:not([type]), input[type="text"], input[type="email"], input[type="password"], input[type="search"], input[type="tel"], input[type="url"], input[type="number"], input[type="date"], input[type="datetime-local"], input[type="month"], input[type="time"], input[type="week"], textarea',
    select: "select",
    toggle: 'input[type="checkbox"]',
    radio: 'input[type="radio"]',
    click: 'button, a[href], input[type="button"], input[type="submit"], input[type="reset"]'
  };
  const selector = selectorsByType[message.inputType];
  const ids = selector
    ? new Set(Array.from(document.querySelectorAll(selector), element => element.id).filter(Boolean))
    : new Set();
  sendResponse({ options: Array.from(ids) });
  return false;
});
