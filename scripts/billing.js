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

  function calculatePayment(totalPaise, status, paidValue, billType = "sale") {
    if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) throw new RangeError("Bill total must be greater than zero.");
    if (billType === "credit") status = "credit";
    const paidPaise = toPaise(paidValue || 0);
    if (paidPaise > totalPaise) throw new RangeError("Amount paid cannot be greater than the bill total.");
    if (status === "credit" && paidPaise !== 0) throw new RangeError("A credit or return bill cannot have an amount paid.");
    if (status === "paid" && paidPaise !== totalPaise) throw new RangeError("For a paid bill, amount paid must equal the bill total.");
    if (status === "unpaid" && paidPaise !== 0) throw new RangeError("For an unpaid bill, amount paid must be zero.");
    if (status === "partial" && (paidPaise <= 0 || paidPaise >= totalPaise)) throw new RangeError("Enter a partial payment greater than zero and less than the total.");
    if (!["paid", "partial", "unpaid", "credit"].includes(status)) throw new RangeError("Choose a valid payment status.");
    return {
      paymentStatus: status,
      amountPaidPaise: status === "credit" ? 0 : paidPaise,
      balancePaise: status === "credit" ? 0 : Math.max(0, totalPaise - paidPaise)
    };
  }

  const api = { toPaise, calculate, calculatePayment };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.BillBookBilling = api;
})();
