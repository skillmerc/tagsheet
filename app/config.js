// Written by scripts/build.mjs from app.config.js. Do not edit.
export default {
  "slug": "tagsheet",
  "name": "Tagsheet",
  "version": "0.1.0",
  "searchTitle": "Tagsheet: bulk QR code label sheets from Excel or CSV",
  "searchDescription": "Turn a CSV or Excel file into static QR code label sheets that line up with your printer. Codes never expire, every code is read back, and nothing is uploaded.",
  "pitch": "Turn a spreadsheet into label sheets that line up with your printer.",
  "whoFor": "Static QR labels for stock, assets and events, from your CSV or Excel file. Codes never expire. A test page lines them up, every code is read back.",
  "steps": [
    "Drop in your CSV or Excel file. Every row is checked: empty, repeat, too long, not a link.",
    "Print a test page and move the labels by 0.1 mm. Pro saves the line-up for each printer.",
    "Download PDFs on 8 Avery layouts, every code read back. Pro saves the job for next week."
  ],
  "privacy": "Nothing uploaded. Your list is read and every code is made in your browser, and nothing of ours sits between a code and its link.",
  "freeIncludes": "Every code type, 50 labels a batch, label sheet PDF, test page, PNG and SVG ZIP, every code read back. No mark of ours.",
  "proIncludes": "Saved line-up per printer, saved jobs to run again, up to 5,000 labels a batch, centre logo, start at any label.",
  "prices": {
    "currency": "USD",
    "free": 0,
    "proMonthly": null,
    "proOnce": 39,
    "appsumo": 15
  },
  "whoShort": "QR labels from your CSV or Excel file",
  "priceText": "Pro USD 39 once, plus VAT where it applies.",
  "footNote": "\"QR Code\" is a registered trademark of DENSO WAVE INCORPORATED.",
  "seatsPerKey": 5,
  "freemius": {
    "productId": "47430",
    "plans": {
      "proMonthly": "",
      "proOnce": "83487",
      "appsumo": "83487"
    },
    "redeemCheckoutUrl": "https://checkout.freemius.com/app/47430/plan/83487/licenses/5/?billing_cycle=lifetime"
  },
  "landingUrl": "https://tagsheet.skillmerc.com/",
  "appUrl": "https://tagsheet.skillmerc.com/app/",
  "redeemUrl": "https://tagsheet.skillmerc.com/redeem/",
  "redeemProduct": "tagsheet",
  "accounts": true,
  "reviewUrl": "",
  "support": "hello@skillmerc.com",
  "accent": "indigo",
  "benchmarks": [
    {
      "name": "10015.io bulk QR",
      "url": "https://10015.io/tools/qr-code-generator",
      "why": "The free floor for bulk QR from a list: we must clearly beat its row checking and live preview"
    },
    {
      "name": "LabelRun",
      "url": "https://www.labelrun.com/",
      "why": "Start on any row and column of a used label sheet"
    },
    {
      "name": "Linear",
      "url": "https://linear.app/",
      "why": "The calm, one-focus layout"
    }
  ],
  "screenshots": [
    {
      "file": "stock-list-checked-1280.webp",
      "alt": "A 48-row stock list read in: every row checked and ready, with the code and label settings beside it"
    },
    {
      "file": "first-labels-done.webp",
      "alt": "The first finished labels, then Download as a ZIP or PDF: 48 labels, every code checked, your list never left your computer"
    },
    {
      "file": "printer-line-up.webp",
      "alt": "Line up with your printer: the Label sheet panel, with the layout, Move right and down in 0.1 mm steps, Print a test page and Save for this printer"
    },
    {
      "file": "wifi-cards.webp",
      "alt": "Wi-Fi cards for a cafe: one code per room that joins the network when scanned"
    }
  ],
  "recording": {
    "length": "53 s",
    "title": "Tagsheet at work",
    "note": "53 seconds in the real app, no sound: a 48-row stock list checked, the label sheet drawn with real codes, then the PDF."
  },
  "audiences": [
    {
      "who": "Shops and stockrooms",
      "line": "A code on every shelf, bin and product, from the stock list you already keep."
    },
    {
      "who": "Office and school IT",
      "line": "Asset tags for laptops and kit, one row each, printed on standard label sheets."
    },
    {
      "who": "Event organisers",
      "line": "Badges and table cards from the guest list, each with its own link."
    },
    {
      "who": "Cafes and venues",
      "line": "Wi-Fi cards for every room that guests scan to join."
    }
  ],
  "faq": [
    {
      "q": "Is my list uploaded? Do the codes expire?",
      "a": "No to both. Your file is read and every code is made in your browser. Each code holds your link or text itself, with nothing of ours in between, so there is no plan to keep paying for."
    },
    {
      "q": "How is this different from a free bulk QR generator?",
      "a": "Tagsheet goes past making the codes. It prints a test page so labels line up with your printer, reads every code back before export, and Pro saves each printer's line-up and the whole job to run again with next week's file."
    },
    {
      "q": "Which label sheets does it print on?",
      "a": "A4 and Letter, eight common sheet layouts (10 to 80 labels a sheet) or your own grid. Print the test page to line it up with your printer."
    },
    {
      "q": "How many labels can I make?",
      "a": "Free makes 50 labels at a time. Pro makes up to 5,000 in one batch, which is what a browser handles well."
    },
    {
      "q": "What does it not do?",
      "a": "No editable codes, scan tracking or short links, no barcodes, no thermal roll printers or direct printing, and no Google Sheets sign-in. Free needs no account."
    },
    {
      "q": "I bought it on AppSumo. Where do I start?",
      "a": "Redeem your code on the redeem page with your name, email and a password. In any other browser, press Sign in with that email and password. One code covers 5 browsers."
    }
  ]
};
