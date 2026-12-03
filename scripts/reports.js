(() => {
  "use strict";

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function localDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function getRange(period, now = new Date()) {
    const end = startOfDay(now);
    end.setDate(end.getDate() + 1);
    let start = startOfDay(now);
    if (period === "week") {
      const daysSinceMonday = (now.getDay() + 6) % 7;
      start.setDate(start.getDate() - daysSinceMonday);
    } else if (period === "month") {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
    }
    return { start, end };
  }

  function isCredit(bill) {
    return bill.billType === "credit" || bill.paymentStatus === "credit";
  }

  function billTotal(bill) {
    return Number.isSafeInteger(bill.totalPaise) ? bill.totalPaise : 0;
  }

  function paidAmount(bill) {
    if (isCredit(bill)) return -billTotal(bill);
    if (Number.isSafeInteger(bill.amountPaidPaise)) return bill.amountPaidPaise;
    return bill.paymentStatus === "paid" ? billTotal(bill) : 0;
  }

  function getBuckets(period, now) {
    const start = getRange(period, now).start;
    if (period === "day") {
      return Array.from({ length: 24 }, (_, hour) => {
        const date = new Date(start);
        date.setHours(hour, 0, 0, 0);
        return { key: `${localDateKey(date)}T${String(hour).padStart(2, "0")}`, label: hour % 3 === 0 ? `${hour % 12 || 12}${hour < 12 ? "a" : "p"}` : "", valuePaise: 0 };
      });
    }
    const length = period === "week" ? 7 : now.getDate();
    return Array.from({ length }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return {
        key: localDateKey(date),
        label: period === "week" ? date.toLocaleDateString("en-IN", { weekday: "short" }) : String(date.getDate()),
        valuePaise: 0
      };
    });
  }

  function getReport(products, bills, period, now = new Date()) {
    const { start, end } = getRange(period, now);
    const selected = bills.filter((bill) => {
      const created = new Date(bill.createdAt);
      return Number.isFinite(created.getTime()) && created >= start && created < end;
    });
    const sales = selected.filter((bill) => !isCredit(bill));
    const credits = selected.filter(isCredit);
    const salesPaise = sales.reduce((sum, bill) => sum + billTotal(bill), 0) - credits.reduce((sum, bill) => sum + billTotal(bill), 0);
    const collectedPaise = selected.reduce((sum, bill) => sum + paidAmount(bill), 0);
    const taxPaise = selected.reduce((sum, bill) => sum + (isCredit(bill) ? -1 : 1) * (bill.taxPaise || 0), 0);
    const taxRates = new Map();
    selected.forEach((bill) => {
      const rate = Number(bill.taxRate) || 0;
      taxRates.set(rate, (taxRates.get(rate) || 0) + (isCredit(bill) ? -1 : 1) * (bill.taxPaise || 0));
    });
    const paymentMethods = new Map();
    selected.forEach((bill) => {
      const amount = paidAmount(bill);
      if (!amount) return;
      const method = bill.paymentMethod || "Other";
      paymentMethods.set(method, (paymentMethods.get(method) || 0) + amount);
    });

    const topProducts = new Map();
    let profitPaise = 0;
    let costedQuantity = 0;
    let totalQuantity = 0;
    selected.forEach((bill) => {
      const sign = isCredit(bill) ? -1 : 1;
      const items = Array.isArray(bill.items) ? bill.items : [];
      const itemSubtotal = items.reduce((sum, item) => sum + (item.lineTotalPaise || (item.unitPricePaise || 0) * (item.quantity || 0)), 0);
      items.forEach((item) => {
        const quantity = Number(item.quantity) || 0;
        const lineTotalPaise = item.lineTotalPaise || (item.unitPricePaise || 0) * quantity;
        const allocatedDiscount = itemSubtotal ? Math.round((bill.discountPaise || 0) * lineTotalPaise / itemSubtotal) : 0;
        const revenuePaise = lineTotalPaise - allocatedDiscount;
        const entry = topProducts.get(item.id) || { id: item.id, name: item.name, unit: item.unit || "piece", quantity: 0, revenuePaise: 0 };
        entry.quantity += sign * quantity;
        entry.revenuePaise += sign * revenuePaise;
        topProducts.set(item.id, entry);
        totalQuantity += quantity;
        const cost = Number.isSafeInteger(item.costPricePaise) ? item.costPricePaise : null;
        if (cost !== null) {
          costedQuantity += quantity;
          profitPaise += sign * (revenuePaise - Math.round(cost * quantity));
        }
      });
    });

    const range30Start = startOfDay(now);
    range30Start.setDate(range30Start.getDate() - 29);
    const units30 = new Map();
    const sales30 = new Set();
    bills.forEach((bill) => {
      const created = new Date(bill.createdAt);
      if (!Number.isFinite(created.getTime()) || created < range30Start || created >= end) return;
      const sign = isCredit(bill) ? -1 : 1;
      (bill.items || []).forEach((item) => {
        units30.set(item.id, (units30.get(item.id) || 0) + sign * (Number(item.quantity) || 0));
        if (sign > 0) sales30.add(item.id);
      });
    });

    const buckets = getBuckets(period, now);
    const bucketMap = new Map(buckets.map((bucket) => [bucket.key, bucket]));
    selected.forEach((bill) => {
      const date = new Date(bill.createdAt);
      const key = period === "day"
        ? `${localDateKey(date)}T${String(date.getHours()).padStart(2, "0")}`
        : localDateKey(date);
      const bucket = bucketMap.get(key);
      if (bucket) bucket.valuePaise += (isCredit(bill) ? -1 : 1) * billTotal(bill);
    });

    const productList = [...topProducts.values()].filter((item) => item.quantity > 0).sort((a, b) => b.quantity - a.quantity);
    return {
      range: { start, end },
      salesPaise,
      collectedPaise,
      taxPaise,
      taxRates: [...taxRates.entries()].filter(([, amountPaise]) => amountPaise !== 0).sort((a, b) => a[0] - b[0]).map(([rate, amountPaise]) => ({ rate, amountPaise })),
      profitPaise,
      costCoverage: totalQuantity ? costedQuantity / totalQuantity : 1,
      saleCount: sales.length,
      topProducts: productList.slice(0, 5),
      paymentMethods: [...paymentMethods.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([method, amountPaise]) => ({ method, amountPaise })),
      lowSales: products.filter((product) => {
        const units = units30.get(product.id) || 0;
        return units > 0 && units < 5;
      }).map((product) => ({ ...product, units30: units30.get(product.id) || 0 })),
      inactive: products.filter((product) => !sales30.has(product.id)),
      buckets
    };
  }

  const api = { getRange, getReport };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.BillBookReports = api;
})();
