/* TagDesk Lite – row checks.
 * RED (hard) = a wrong value; the row can't print until it's fixed.
 * AMBER (soft) = an empty field; the row prints only after "Print without them".
 */
(function (TD) {
  "use strict";

  const RED = 2, AMBER = 1;
  const cleanPrice = (v) => v.replace(/[₹,\s]/g, "");

  // One rule per type: (value, field) → problem, or "" when fine. Add a type by adding a rule.
  const RULES = {
    barcode: (v) => (/^[A-Za-z0-9-]{1,20}$/.test(v) ? "" : "must be 1–20 letters or digits"),
    copies: (v) => (/^[1-9]\d*$/.test(v) ? "" : "must be 1 or more"),
    price: (v) => (/^\d+(\.\d{1,2})?$/.test(cleanPrice(v)) ? "" : "must be a number like 7999.00"),
    number: (v) => (/^\d+(\.\d+)?$/.test(v) ? "" : "must be a number"),
    monthyear: (v) => (/^(0[1-9]|1[0-2])\/20\d\d$/.test(v) ? "" : "must be MM/YYYY, month 01–12"),
    choice: (v, f) => {
      const opts = TD.fields.options(f);
      return !opts.length || opts.some((o) => o.toLowerCase() === v.toLowerCase()) ? "" : `must be ${opts.join(", ")}`;
    },
  };
  const WHEN_EMPTY = {
    barcode: (f) => `${f.name} is empty — needed for the barcode`,
    copies: (f) => `${f.name} must be 1 or more`,
  };

  /** Issues for one row's values: [{ level, key, message }]. Fixed values aren't checked. */
  function row(values, fields) {
    const issues = [];
    for (const f of fields) {
      if (TD.fields.isFixed(f)) continue;
      const v = values[f.key] ?? "";
      if (!v) {
        if (WHEN_EMPTY[f.type]) issues.push({ level: RED, key: f.key, message: WHEN_EMPTY[f.type](f) });
        else if (f.onTag) issues.push({ level: AMBER, key: f.key, message: `${f.name} is empty` });
        continue;
      }
      const problem = RULES[f.type]?.(v, f);
      if (problem) issues.push({ level: RED, key: f.key, message: `${f.name} ${problem}` });
    }
    return issues;
  }

  /** "hard" | "soft" | "dropped" | "good". dropped = has empty fields and the user chose to print without them. */
  function status(issues, dropped) {
    if (issues.some((i) => i.level === RED)) return "hard";
    if (issues.length) return dropped ? "dropped" : "soft";
    return "good";
  }

  const printable = (st) => st === "good" || st === "dropped";

  TD.checks = { RED, AMBER, RULES, row, status, printable, cleanPrice };
})(window.TagDesk);
