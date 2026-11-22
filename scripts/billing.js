(() => {
  "use strict";
  function toPaise(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) throw new RangeError("Amounts must be zero or greater.");
    return Math.round((amount + Number.EPSILON) * 100);
  }

  function calculate(lines, discountRupees, taxPercent) {
    if (!Array.isArray(lines) || lines.length === 0) throw new RangeError("Add at least one product.");
    const items = lines.map((line) => {
      const quantity = Number(line.quantity);
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99999) throw new RangeError("Quantity must be a whole number between 1 and 99,999.");
      const unitPricePaise = Number.isSafeInteger(line.unitPricePaise) ? line.unitPricePaise : toPaise(line.unitPrice);
      if (unitPricePaise < 1) throw new RangeError("Product price must be greater than zero.");
      return { ...line, quantity, unitPricePaise, lineTotalPaise: unitPricePaise * quantity };
    });
    const subtotalPaise = items.reduce((sum, item) => sum + item.lineTotalPaise, 0);
    const discountPaise = toPaise(discountRupees || 0);
    if (discountPaise > subtotalPaise) throw new RangeError("Discount cannot be greater than the subtotal.");
    const rate = Number(taxPercent || 0);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new RangeError("Tax must be between 0% and 100%.");
    const taxablePaise = subtotalPaise - discountPaise;
    const taxPaise = Math.round(taxablePaise * rate / 100);
    return { items, subtotalPaise, discountPaise, taxRate: rate, taxPaise, totalPaise: taxablePaise + taxPaise };
  }

  const api = { toPaise, calculate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.BillBookBilling = api;
})();
