const test = require("node:test");
const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");
global.crypto = webcrypto;

const storage = new Map();
global.localStorage = {
  getItem(key) { return storage.has(key) ? storage.get(key) : null; },
  setItem(key, value) { storage.set(key, String(value)); },
  removeItem(key) { storage.delete(key); }
};

const { isConfigured, setPin, verifyPin, removePin } = require("../scripts/security.js");

test("stores a salted PIN hash and verifies/removes the local app lock", async () => {
  assert.equal(isConfigured(), false);
  await assert.rejects(() => setPin("123"), /4 to 12 digits/);
  await setPin("2468");
  assert.equal(isConfigured(), true);
  assert.equal(await verifyPin("0000"), false);
  assert.equal(await verifyPin("2468"), true);
  assert.notEqual(storage.get("bill-book-pin-lock").includes("2468"), true);
  removePin();
  assert.equal(isConfigured(), false);
  assert.equal(await verifyPin("anything"), true);
});
