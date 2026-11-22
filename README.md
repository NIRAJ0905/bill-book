# Bill Book

Bill Book is an offline-first, installable billing PWA for small Indian shops. It uses plain HTML, CSS, and JavaScript. Product, shop, and bill records stay on the device in IndexedDB; the app does not connect to a billing server or initiate payments.

## Run locally

PWA service workers require HTTPS or localhost. From this folder, run:

```sh
npm install
npm test
python -m http.server 8000
```

Open `http://localhost:8000` in a browser. The QR library is bundled in `assets/vendor/qrcode.js`, so QR creation does not require the network.

To refresh the vendored library after changing its pinned version:

```sh
npm install
Copy-Item node_modules\qrcode-generator\dist\qrcode.js assets\vendor\qrcode.js
```

## Install on Android

Deploy the folder to a static host with HTTPS, open the URL in Chrome on Android, then choose **Install app** or **Add to Home screen**. Load the app once while online so its service worker can cache the app shell; bills and products remain available offline afterward.

## Features

- Shop profile, searchable product catalogue, and add/edit/delete product actions.
- Multi-item bills with quantities, rupee discounts, percentage tax on the discounted subtotal, and unique daily bill numbers.
- Bill history search and today/previous sales summaries.
- UPI payment QR with the bill's exact INR total. It only creates a payment URI/QR; payment is completed separately in a UPI app.
- Invoice image download and native file sharing where supported.
- Responsive mobile layout, installable manifest, app icons, and versioned offline app-shell cache.

## Data and calculation notes

All amounts are stored as integer paise. A bill saves product name and price snapshots so later catalogue edits cannot alter old invoices. The default tax calculation is `round((subtotal - discount) × tax rate)` in paise. This is a general bill calculator, not a GST compliance or tax-filing tool; configure tax according to your shop's requirements.

Data is local to the browser profile and device. Clearing browser/site data can remove it. Export/backup and multi-device synchronization are not included.

## Tests

`npm test` checks paise precision, subtotal/discount/tax calculations, invalid inputs, and UPI URI contents.
