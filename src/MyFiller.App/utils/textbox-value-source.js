var DRE = DRE || {};
DRE.TextboxValueSource = DRE.TextboxValueSource || {};

(function (context) {
  const maxCount = BigInt(Number.MAX_SAFE_INTEGER);

  function parseScaled(value, precision) {
    const text = String(value ?? "").trim();
    const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text);
    if (!match || (match[3] || "").length > precision || text.length > 100) {
      throw new Error(`invalid number "${text}" for ${precision} decimal places`);
    }
    const digits = match[2] + (match[3] || "").padEnd(precision, "0");
    const result = BigInt(digits);
    return match[1] === "-" ? -result : result;
  }

  function range(source) {
    const decimal = source.type === "random-decimal";
    if (!decimal && source.type !== "random-integer") {
      throw new Error(`unknown textbox value source "${source.type}"`);
    }
    const precisionText = String(source.precision ?? "").trim();
    const precision = decimal ? Number(precisionText) : 0;
    if (decimal && (!/^\d+$/.test(precisionText) || !Number.isSafeInteger(precision) || precision > 12)) {
      throw new Error("decimal places must be an integer from 0 to 12");
    }
    const start = parseScaled(source.start, precision);
    const end = parseScaled(source.end, precision);
    const step = decimal ? 1n : parseScaled(source.step, 0);
    if (start > end) throw new Error("range start must not exceed its end");
    if (step <= 0n) throw new Error("range step must be positive");
    const count = (end - start) / step + 1n;
    if (count > maxCount) throw new Error("range contains too many possible values");
    return { start, step, count, precision };
  }

  function format(value, precision) {
    const sign = value < 0n ? "-" : "";
    const digits = (value < 0n ? -value : value).toString().padStart(precision + 1, "0");
    return precision ? `${sign}${digits.slice(0, -precision)}.${digits.slice(-precision)}` : sign + digits;
  }

  function randomRangeValue(source, random = Math.random) {
    const { start, step, count, precision } = range(source);
    const index = BigInt(Math.floor(random() * Number(count)));
    return format(start + index * step, precision);
  }

  context.validateRange = range;
  context.randomRangeValue = randomRangeValue;
})(DRE.TextboxValueSource);
