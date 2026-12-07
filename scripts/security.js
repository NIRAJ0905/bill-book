(() => {
  "use strict";

  const STORAGE_KEY = "bill-book-pin-lock";
  const ITERATIONS = 310000;

  function bytesToHex(bytes) {
    return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function hexToBytes(hex) {
    if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) throw new TypeError("The saved PIN lock is invalid.");
    return new Uint8Array(hex.match(/.{2}/g).map((value) => parseInt(value, 16)));
  }

  async function derivePinHash(pin, salt) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
      key,
      256
    );
    return new Uint8Array(bits);
  }

  function isConfigured() {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  }

  async function setPin(pin) {
    if (!/^\d{4,12}$/.test(String(pin))) throw new RangeError("Choose a PIN with 4 to 12 digits.");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await derivePinHash(String(pin), salt);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 1,
      salt: bytesToHex(salt),
      hash: bytesToHex(hash)
    }));
  }

  async function verifyPin(pin) {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return true;
    let config;
    try {
      config = JSON.parse(saved);
      if (!config || config.version !== 1) throw new TypeError();
      const expected = hexToBytes(config.hash);
      const actual = await derivePinHash(String(pin), hexToBytes(config.salt));
      if (expected.length !== actual.length) return false;
      let difference = 0;
      actual.forEach((value, index) => { difference |= value ^ expected[index]; });
      return difference === 0;
    } catch (error) {
      if (error instanceof TypeError) throw new TypeError("The saved PIN lock is invalid. Remove the lock from this browser's site data to continue.");
      throw error;
    }
  }

  function removePin() {
    localStorage.removeItem(STORAGE_KEY);
  }

  const api = { isConfigured, setPin, verifyPin, removePin };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.BillBookSecurity = api;
})();
