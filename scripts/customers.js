(() => {
  "use strict";

  function normalizePhone(value) {
    let digits = String(value || "").replace(/\D/g, "");
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    return digits;
  }

  function customerId(phone) {
    const normalized = normalizePhone(phone);
    return normalized ? `phone:${normalized}` : "";
  }

  function customerKey(name, phone) {
    return customerId(phone) || `name:${String(name || "").trim().toLocaleLowerCase()}`;
  }

  function summarizeCustomers(customers, bills) {
    const entries = new Map();
    const entriesById = new Map();
    const deletedIds = new Set();
    const deletedKeys = new Set();
    customers.forEach((customer) => {
      if (customer.deleted) {
        deletedIds.add(customer.id);
        deletedKeys.add(customerKey(customer.name, customer.phone));
        return;
      }
      const key = customerKey(customer.name, customer.phone);
      const entry = { ...customer, bills: [], purchaseTotalPaise: 0, outstandingPaise: 0, lastPurchaseAt: "" };
      entries.set(key, entry);
      entriesById.set(customer.id, entry);
    });
    bills.forEach((bill) => {
      const name = String(bill.customerName || "").trim();
      const phone = String(bill.customerPhone || "").trim();
      if (!name && !phone) return;
      const key = customerKey(name, phone);
      if ((bill.customerId && deletedIds.has(bill.customerId)) || deletedKeys.has(key)) return;
      let customer = bill.customerId ? entriesById.get(bill.customerId) : null;
      if (!customer) customer = entries.get(key);
      if (!customer) {
        customer = { id: customerId(phone) || key, name: name || "Customer", phone, loyaltyDiscountPercent: 0, bills: [], purchaseTotalPaise: 0, outstandingPaise: 0, lastPurchaseAt: "" };
        entries.set(key, customer);
      } else {
        if (!customer.name || customer.name === "Customer") customer.name = name;
        if (!customer.phone) customer.phone = phone;
      }
      customer.bills.push(bill);
      const isCredit = bill.billType === "credit" || bill.paymentStatus === "credit";
      customer.purchaseTotalPaise += (isCredit ? -1 : 1) * (Number(bill.totalPaise) || 0);
      if (!isCredit) customer.outstandingPaise += Math.max(0, Number(bill.balancePaise) || 0);
      if (!customer.lastPurchaseAt || bill.createdAt > customer.lastPurchaseAt) customer.lastPurchaseAt = bill.createdAt;
    });
    return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  function loyaltyDiscountPaise(subtotalPaise, percent) {
    const rate = Number(percent);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new RangeError("Loyalty discount must be between 0% and 100%.");
    if (!Number.isSafeInteger(subtotalPaise) || subtotalPaise < 0) throw new RangeError("Subtotal must be a non-negative amount.");
    return Math.round(subtotalPaise * rate / 100);
  }

  function validateCustomer(name, phone, loyaltyDiscountPercent) {
    if (!String(name || "").trim()) throw new RangeError("Enter the customer's name.");
    const normalized = normalizePhone(phone);
    if (normalized.length < 10 || normalized.length > 15) throw new RangeError("Enter a valid mobile number.");
    const rate = Number(loyaltyDiscountPercent);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new RangeError("Loyalty discount must be between 0% and 100%.");
    return { id: customerId(phone), name: String(name).trim(), phone: String(phone).trim(), loyaltyDiscountPercent: rate };
  }

  function buildReminder(customer, bills, shopName = "Your shop") {
    const pending = bills.filter((bill) =>
      (bill.customerId === customer.id ||
        customerKey(bill.customerName, bill.customerPhone) === customerKey(customer.name, customer.phone)) &&
      Number(bill.balancePaise) > 0 &&
      bill.billType !== "credit" &&
      bill.paymentStatus !== "credit"
    );
    const balancePaise = pending.reduce((sum, bill) => sum + bill.balancePaise, 0);
    if (!balancePaise) return "";
    const billNumbers = pending.map((bill) => bill.billNumber).filter(Boolean);
    const dueDates = pending.map((bill) => bill.dueDate).filter(Boolean).sort();
    const dueText = dueDates.length ? ` Due date: ${dueDates[0]}.` : "";
    const billsText = billNumbers.length ? ` for bill${billNumbers.length === 1 ? "" : "s"} ${billNumbers.join(", ")}` : "";
    return `Hello ${customer.name}, this is a friendly payment reminder from ${shopName}. The pending balance is ₹${(balancePaise / 100).toFixed(2)}${billsText}.${dueText} Please let us know if you have already paid. Thank you.`;
  }

  function shareUrls(phone, message) {
    const digits = normalizePhone(phone);
    const whatsappNumber = digits.length === 10 ? `91${digits}` : digits;
    return {
      whatsapp: `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`,
      sms: `sms:${digits}?body=${encodeURIComponent(message)}`
    };
  }

  const api = { normalizePhone, customerId, summarizeCustomers, loyaltyDiscountPaise, validateCustomer, buildReminder, shareUrls };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.BillBookCustomers = api;
})();
