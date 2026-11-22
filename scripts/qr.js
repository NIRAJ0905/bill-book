(() => {
  "use strict";
  function buildUpiUri(settings, bill) {
    const upiId = String(settings.upiId || "").trim();
    if (!/^[\w.-]+@[\w.-]+$/.test(upiId)) throw new Error("Add a valid UPI ID in Shop settings to create a payment QR.");
    if (!Number.isSafeInteger(bill.totalPaise) || bill.totalPaise <= 0) throw new Error("A payment QR needs a bill total greater than zero.");
    const params = new URLSearchParams({
      pa: upiId,
      pn: String(settings.name || "Shop").slice(0, 80),
      am: (bill.totalPaise / 100).toFixed(2),
      cu: "INR",
      tn: `Bill ${bill.billNumber}`.slice(0, 80),
      tr: bill.billNumber
    });
    return `upi://pay?${params.toString()}`;
  }

  function createDataUrl(settings, bill) {
    if (typeof window.qrcode !== "function") throw new Error("The local QR library could not be loaded.");
    const code = window.qrcode(0, "M");
    code.addData(buildUpiUri(settings, bill), "Byte");
    code.make();
    return code.createDataURL(6, 4);
  }

  const api = { buildUpiUri, createDataUrl };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.BillBookQR = api;
})();
