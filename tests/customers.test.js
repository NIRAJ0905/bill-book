const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizePhone,
  customerId,
  summarizeCustomers,
  loyaltyDiscountPaise,
  validateCustomer,
  buildReminder,
  shareUrls
} = require("../scripts/customers.js");

test("normalizes Indian mobile formats and validates customer discounts", () => {
  assert.equal(normalizePhone("+91 98765-43210"), "9876543210");
  assert.equal(customerId("09876543210"), "phone:9876543210");
  assert.deepEqual(validateCustomer("Asha Patil", "+91 98765 43210", "5"), {
    id: "phone:9876543210",
    name: "Asha Patil",
    phone: "+91 98765 43210",
    loyaltyDiscountPercent: 5
  });
  assert.equal(loyaltyDiscountPaise(10001, 5), 500);
  assert.throws(() => validateCustomer("Asha", "123", 0), /valid mobile/);
  assert.throws(() => loyaltyDiscountPaise(10000, 101), /between 0% and 100%/);
});

test("summarizes purchase history and open balances across credit returns", () => {
  const customers = [{ id: "phone:9876543210", name: "Asha", phone: "+91 98765 43210", loyaltyDiscountPercent: 5 }];
  const bills = [
    { id: "sale", customerId: customers[0].id, customerName: "Asha", customerPhone: "9876543210", totalPaise: 10000, balancePaise: 2500, paymentStatus: "partial", createdAt: "2026-12-01T10:00:00Z", billNumber: "BB-1" },
    { id: "return", customerId: customers[0].id, customerName: "Asha", customerPhone: "9876543210", totalPaise: 2000, balancePaise: 0, billType: "credit", paymentStatus: "credit", createdAt: "2026-12-02T10:00:00Z", billNumber: "BB-2" },
    { id: "walkin", customerName: "", customerPhone: "", totalPaise: 5000, balancePaise: 5000 }
  ];
  const [customer] = summarizeCustomers(customers, bills);
  assert.equal(customer.purchaseTotalPaise, 8000);
  assert.equal(customer.outstandingPaise, 2500);
  assert.equal(customer.bills.length, 2);
  assert.match(buildReminder(customer, bills, "Corner Shop"), /₹25\.00/);
  assert.match(buildReminder(customer, bills, "Corner Shop"), /BB-1/);
  assert.equal(buildReminder({ ...customer, id: "phone:9999999999", phone: "9999999999" }, bills), "");
});

test("keeps historical bills out of the directory after a customer profile is deleted", () => {
  const customer = { id: "phone:9876543210", name: "Asha", phone: "9876543210" };
  const bill = { customerId: customer.id, customerName: customer.name, customerPhone: customer.phone, totalPaise: 10000 };
  const directory = summarizeCustomers([{ ...customer, deleted: true }], [bill]);
  assert.deepEqual(directory, []);
  assert.equal(bill.totalPaise, 10000);
});

test("builds WhatsApp and SMS share links without sending messages", () => {
  const urls = shareUrls("+91 98765 43210", "Hello Asha & thank you");
  assert.match(urls.whatsapp, /^https:\/\/wa\.me\/919876543210\?text=/);
  assert.match(urls.whatsapp, /%26/);
  assert.match(urls.sms, /^sms:9876543210\?body=/);
});
