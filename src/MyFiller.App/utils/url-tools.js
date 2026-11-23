var DRE = DRE || {};
DRE.UrlUtils = DRE.UrlUtils || {};


(function (context) {

  function urlWithoutProtocol(url) {
    var result = url.replace(/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//, "");
    result = result.replace(/\/$/, '');
    return result;
  }

  function getFullUrl(url) {
    var result = urlWithoutProtocol(url);
    result = result.replace(/\/$/, '');
    return result;
  }

  function getUrlOnly(url) {
    const parsedUrl = new URL(url);
    const hostPart = parsedUrl.host || parsedUrl.hostname || "";
    var result = `${hostPart}${parsedUrl.pathname}`;
    result = result.replace(/\/$/, '');
    return result;
  }

  function getDomainOnly(url) {
    const parsedUrl = new URL(url);
    const hostPart = parsedUrl.host || parsedUrl.hostname || "";
    var result = hostPart;
    result = result.replace(/\/$/, '');
    return result;
  }

  function buildPathSelector(pageUrl, pageSelector) {
    let result = "";
    
    if (!pageUrl || !pageSelector) {
      return result;
    }

    try {
      switch (pageSelector) {
        case "full-url":
          result = getFullUrl(pageUrl);
          break;
        case "url-only":
          result = getUrlOnly(pageUrl);
          break;
        case "domain-only":
          result = getDomainOnly(pageUrl);
          break;
        default:
          result = urlWithoutProtocol(pageUrl);
          break;
      }
    } catch (error) {
      result = "";
    }

    return result;
  }

  function matchesPageUrl(actionSetUrl, currentPageUrl, pageSelector) {
    const selector = pageSelector || "full-url";
    const actionSetAddress = buildPathSelector(actionSetUrl, selector);
    const currentPageAddress = buildPathSelector(currentPageUrl, selector);

    if (!actionSetAddress || !currentPageAddress) {
      return false;
    }

    const normalizedActionSetAddress = actionSetAddress.toLowerCase();
    const normalizedCurrentPageAddress = currentPageAddress.toLowerCase();

    if (selector === "url-only") {
      return normalizedCurrentPageAddress === normalizedActionSetAddress
        || normalizedCurrentPageAddress.startsWith(`${normalizedActionSetAddress}/`);
    }

    return normalizedCurrentPageAddress === normalizedActionSetAddress;
  }

  // Public functions
  context.urlWithoutProtocol = urlWithoutProtocol;
  context.getFullUrl = getFullUrl;
  context.getUrlOnly = getUrlOnly;
  context.getDomainOnly = getDomainOnly;
  context.buildPathSelector = buildPathSelector;
  context.matchesPageUrl = matchesPageUrl;
})(DRE.UrlUtils);
