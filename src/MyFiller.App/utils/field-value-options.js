function getFieldValueOptions(selector, inputType) {
  if (typeof selector !== "string" || !selector.trim()) {
    return [];
  }

  let targets;
  try {
    targets = Array.from(document.querySelectorAll(selector));
  } catch {
    return [];
  }

  if (inputType === "select") {
    if (targets.length !== 1 || targets[0].tagName !== "SELECT") {
      return [];
    }

    return Array.from(targets[0].options, (option, index) => ({
      value: option.value,
      text: option.text,
      number: index + 1
    }));
  }

  if (inputType !== "radio" || targets.length === 0 || targets.some(target =>
    target.tagName !== "INPUT" || target.type !== "radio"
  )) {
    return [];
  }

  if (targets.length > 1) {
    const first = targets[0];
    if (!first.name || targets.some(target =>
      target.name !== first.name || target.form !== first.form
    )) {
      return [];
    }
  }

  return targets.map((radio, index) => {
    const labels = radio.labels ? Array.from(radio.labels) : [];
    const text = labels
      .filter(isVisibleFieldValueLabel)
      .map(label => normalizeFieldValueText(label.innerText ?? label.textContent))
      .find(Boolean) ?? null;

    return {
      value: radio.value,
      text,
      number: index + 1
    };
  });
}

function getFieldValueOptionValues(options, valueType) {
  const property = valueType === "text" ? "text" : valueType === "number" ? "number" : "value";
  return options.flatMap(option => {
    const value = option[property];
    if (value === null || value === undefined) {
      return [];
    }
    return [{ value: String(value), text: String(value) || "(empty)" }];
  });
}

function isVisibleFieldValueLabel(label) {
  if (typeof label.getClientRects === "function" && label.getClientRects().length === 0) {
    return false;
  }
  if (typeof getComputedStyle === "function") {
    const style = getComputedStyle(label);
    if (style.display === "none" || style.visibility === "hidden" ||
        style.visibility === "collapse" || style.opacity === "0") {
      return false;
    }
  }
  return true;
}

function normalizeFieldValueText(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}
