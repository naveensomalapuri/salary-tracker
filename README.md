# 💰 Salary Tracker
### Naveen Somalapuri — Mobile Finance Manager

A mobile-first web app to manage your monthly finances directly from your phone. All data is stored as clean **JSON files in your Google Drive** — no Excel formatting issues, no laptop needed.

---

## ✨ Features

| Feature | Details |
|---|---|
| 📋 **Monthly files** | Auto-creates `March-2026_Salary_Tracker.json` from your master template each month |
| 📤 **Next Month carry-over** | Stage an expense now; saving the month puts it into next month's file automatically |
| ✏️ **Inline editing** | Tap any cell to edit values, status, dates, amounts directly in the table — negative amounts, or Returned larger than Amount in lending, are rejected |
| 🔔 **Due-date alerts** | Unpaid bills and open lending entries that are overdue or due within 3 days appear at the top of the dashboard |
| 📈 **Insights** | Projected month-end balance, spending by category, loan / EMI summary and a comparison with last month |
| ➕ **Add / Delete rows** | Mobile-friendly form to add entries, one-tap delete |
| ☁️ **Save to Drive** | One tap saves your JSON back to Google Drive (warns if the file was changed on another device since you loaded it) |
| 📊 **Export Excel** | Download a formatted `.xlsx` anytime from the Dashboard (or the sync bar) |
| 🔎 **Filter entries** | A filter box on every section finds rows by name, category, status or amount (all words must match). It only changes what you see — nothing is edited or saved |
| 💾 **JSON backup** | Settings → *Download this month (JSON backup)* saves the exact file Save would write (including unsaved changes) to your device |
| 🔒 **Your data stays yours** | Entries are stored only as files in your own Google Drive; the app has no server of its own and no access to your bank or SMS |
| 🌙 **Day / Night mode** | Toggle between dark and light theme — preference is remembered |
| 📅 **Month picker** | Switch any month/year freely |
| 📱 **Mobile first** | Built for phone, works on desktop too |

---

## 📂 Data Storage (JSON)

Each month's file is a clean JSON file saved in your Drive folder:

```
Drive Folder/
├── master.json                          ← your template (never modified)
├── January-2026_Salary_Tracker.json
├── February-2026_Salary_Tracker.json
├── March-2026_Salary_Tracker.json
└── ...
```

**No more Excel formatting issues.** The app reads/writes pure JSON. Use the **📊 Export Excel** button whenever you want a spreadsheet copy.

---

## 📋 Tabs & What They Track

| Tab | What it tracks |
|---|---|
| **Dashboard** | Due alerts, Income, Paid Expenses, Savings, Net Balance, Projected Month-End, category spending, loans, month comparison |
| **Insights** | Monthly trends, budget vs actual, savings goals, rule-based insights |
| **Accounts** | One total per card / bank account, combining Fixed, Bills & Utilities, Variable and Unexpected expenses |
| **Income** | Salary and other income sources |
| **Savings** | Money set aside, with optional target amounts |
| **Fixed Expenses** | EMIs, loans, insurance (monthly fixed amounts) |
| **Bills & Utilities** | Rent, recharges, bills (mostly fixed) — called *Semi Fixed* before December 2026. Only the name on screen changed: files still store this table as `semifixed`, and an Apply To of "Semi Fixed", so every app version reads them the same way |
| **Variable Expenses** | Weekly market, fuel, daily expenses |
| **Unexpected** | Medical, repairs, surprise costs |
| **Carry to Next Month** | Expenses to carry into next month (Variable / Unexpected / Fixed / Bills & Utilities) |
| **Lending & Borrowing** | Money lent/borrowed with auto balance tracking |

### Status Values

- **Income & all Expense tabs:** `Paid` · `Pending` · `Delayed`
- **Savings:** `Saved` · `Pending` · `Withdrawn`
- **Carry to Next Month:** `Staged` · `Migrated`
- **Lending & Borrowing:** `Fully Paid` · `Partially Paid` · `Delayed`

### Dashboard Logic

The dashboard **only counts rows where `status = Paid`** (or `Saved` for savings, minus `Withdrawn`). Status matching ignores case and extra spaces, and amounts like `1,250` or `₹500` are read correctly.

| Card | What it shows |
|---|---|
| **Income Received** | Sum of income rows marked Paid (Expected total = Paid + Pending + Delayed) |
| **Total Expenses (Paid)** | Sum of Fixed + Bills & Utilities + Variable + Unexpected rows marked Paid (Still to pay = Pending + Delayed) |
| **Total / Net Savings** | Saved − Withdrawn (a Withdrawn row is money taken back out of savings, so it returns to the balance), with progress toward the summed Target Amount, and the **savings rate** = Net Saved ÷ Income Received (1 decimal; — when nothing is received yet) |
| **Net Balance** | Income Received − Paid Expenses − Net Saved |
| **Pending Income** | Sum of income rows marked Pending (Delayed shown underneath) |
| **Projected Month-End** | Expected income (Paid + Pending + Delayed) − all expenses (Paid + Pending + Delayed) − (Net Saved + Pending savings) |
| **Spent + Saved vs Income** | (Paid Expenses + Net Saved) ÷ Income Received — can exceed 100%, and shows by how much you are over |

The breakdown table shows **Paid**, **Pending**, and **Delayed** per expense category, a **Total Expenses** row (matches the card), and Savings on its own row.

**Due Soon** lists Fixed / Bills & Utilities rows not marked Paid, using **Date To Pay** (a day of the month like `5` or `5th`, or a full date like `2026-10-05` / `05/10/2026`), plus open lending entries by **Due Date** — anything overdue or due within 3 days.

**Spending by Category** groups all paid expenses by Category (case-insensitive; blank → Uncategorized), largest first, top 7 plus "Other". Tap a category to see its Subcategories.

**Loans & EMIs** uses Fixed / Bills & Utilities rows that have a Loan Number or Total Loan Amount: EMIs this month (their Amount), principal remaining (Pending Amount), % repaid, average interest weighted by what's outstanding, and EMI burden as a % of expected income — flagged only when it is above 40% (exactly 40% counts as within), a common lender rule of thumb (not an RBI regulation). All percentages are computed exactly from whole paise and rounded half away from zero.

**Compared to last month** reads the previous month's file and shows income, paid expenses (per category), net savings and net balance side by side; for money going out, an increase is shown as bad.

**Lending & Borrowing** is shown separately: Total Lent, Total Borrowed, **To Receive** (open Lent balances) and **To Pay** (open Borrowed balances). Balance = Amount − Returned; an entry is settled when it is marked Fully Paid or nothing is left to return. Next Month is also excluded from the totals.

The Excel export uses exactly the same numbers, and amount columns are exported as real numbers so you can SUM them in Excel.

### Accounts (expenses per card / bank account)

Every expense table (**Fixed, Bills & Utilities, Variable, Unexpected**) has an **Account Used** column: the card or bank account that paid it (e.g. *SBI*, *RBL CC*, *ICICI Savings*). The **Accounts** tab adds them up automatically, one total per account, across all four tables:

> **SBI total = sum of the Paid expenses whose Account Used is SBI, in every expense table** (Pending + Delayed shown separately as "still to pay").

- **Payment Mode vs Account Used:** Payment Mode is *how* you paid (UPI, Cash, Credit Card, Debit Card, NEFT, Auto Debit…). Account Used is *which* account paid — your bank (a debit card spends from its bank, e.g. *SBI*) or a credit card (each card is its own account, e.g. *RBL Credit Card*). Every dropdown in the app is A→Z (Status, Type, Apply To included); in Account Used your own accounts are listed first. Values already saved in a table stay in that table's list, and every entry keeps showing its own saved value.
- Nothing to enter twice: choose the account once on the expense, and the Accounts tab follows every edit, account change, status change and delete.
- Tap an account to see its expenses grouped by their original table, with the date, payment mode, status and amount.
- **Payment Mode links:** older Fixed / Bills & Utilities entries often name the card only in *Payment Mode* (e.g. "RBL Credit Card"). In **Manage accounts → Link Payment Modes** you can link such a mode to an account, with a preview of what it adds. Linked entries count for that account in every month; unlinking undoes it instantly. Generic methods (UPI, PhonePe, Cash, NEFT, Auto Debit…) are never linked, because they don't say which bank paid. No month file is changed.
- Expenses with no Account Used and no linked Payment Mode are listed under **Unassigned**.
- Create, **rename** or **archive** accounts with **Manage accounts**. Renaming keeps earlier expenses counting under the new name; archiving hides an old card from the dropdowns while keeping its history. The list (with a stable id per account, earlier names and Payment Mode links) is saved in `Salary_Tracker_Plan.json` in your Drive folder.
- A row that **pays off another account** — e.g. the SBI CC bill paid from SBI Savings — can set **Card Bill / Transfer To**. It is listed separately and not added to any account's spending, so card purchases aren't counted twice. (The Dashboard's Expenses Paid is unchanged and still includes it.)
- The tab checks that the accounts (plus card bills/transfers) add up exactly to the Dashboard's Expenses Paid, and shows earlier months side by side.

### Next Month carry-over

Rows in the **Carry to Next Month** tab (called *Next Month* before December 2026) with status `Staged` go into next month's file (into the section chosen in **Apply To**, with status `Pending`) **when you save the month** — you don't have to open next month. If next month has no file yet, it is created from `master.json` with the entries in it. Entries already in next month are kept, and each staged entry is added only once (it is recognised by its id, not by its name or amount).

The order is always: this month is saved → next month is updated and read back to confirm → only then are the rows marked `Migrated` here. If anything fails (no connection, Drive busy, next month changed on another device), the rows stay `Staged`, the app says so, and **Sync now** in the Next Month tab retries — a retry never adds an entry twice. Opening next month with **Load / Create Month File** also still picks up any staged entries. Details: [docs/engineering/AUTO_NEXT_MONTH_SYNC_DESIGN.md](docs/engineering/AUTO_NEXT_MONTH_SYNC_DESIGN.md).

---

## 🚀 Deployment — GitHub Pages

### Step 1 — Create GitHub Repo
1. Go to [github.com](https://github.com) and create a **New Repository**
2. Name it `salary-tracker`
3. Upload `index.html` to the repo root
4. Go to **Settings → Pages → Source: Deploy from branch → main → / (root)**
5. Your app URL: `https://naveensomalapuri.github.io/salary-tracker/`

---

## 🔑 Google API Setup (One-Time)

### Step 1 — Create Google Cloud Project
1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Click **New Project** → give it a name → Create
3. Select the project

### Step 2 — Enable Google Drive API
1. Go to **APIs & Services → Library**
2. Search **Google Drive API** → Enable

### Step 3 — Create OAuth 2.0 Client ID
1. Go to **APIs & Services → Credentials → Create Credentials → OAuth Client ID**
2. If prompted, configure consent screen: **External** → fill App name → Save
3. Application type: **Web Application**
4. Under **Authorized JavaScript origins** add:
   ```
   https://naveensomalapuri.github.io
   ```
5. Click **Create** → copy the **Client ID**

### Step 4 — Get Your Destination Folder ID
1. Open the Google Drive folder where you want monthly files saved
2. URL looks like: `https://drive.google.com/drive/folders/XXXXXXXX`
3. Copy the ID after `/folders/` — that is your **Folder ID**

### Step 5 — Upload master.json
New month files are created from `master.json` in your Drive (there is no built-in fallback):
1. Upload `master.json` to your Drive folder (keep it private — the signed-in account just needs access)
2. Right-click → Get link → copy the File ID from between `/d/` and `/view`
3. Paste it in the app Settings as **Master JSON File ID**

> **Pre-configured defaults already in the app:**
> - Master File ID: `1HNzAmH7cP7CRMtQyb8XkkyB0ttkNKicw`
> - Folder ID: `1FpSq1CKfMec2P3p15C8U7HFYgK-HLiNE`

### Step 6 — Configure the App
1. Open the app → tap **⚙️** in the top-right header
2. Paste your **Client ID**, **Master JSON File ID**, and **Folder ID**
3. Tap **💾 Save**

---

## 📱 Monthly Workflow

1. Open `https://naveensomalapuri.github.io/salary-tracker/` on your phone
2. Tap **Continue with Google** → sign in
3. Tap **📅** → select the month → **Apply**
4. On the Dashboard tap **📋 Load / Create Month File**
   - File already exists → loads it instantly from Drive
   - New month → auto-creates `Month-Year_Salary_Tracker.json` from master template
5. Go through each tab and update your data
6. Tap **☁️ Save** in the bottom bar to save back to Drive
7. Tap **📊 Excel** to download a `.xlsx` spreadsheet copy anytime

---

## 🔧 Tech Stack

| Tool | Purpose |
|---|---|
| HTML + CSS + JavaScript | Entire app — no frameworks, no build step, no server |
| Google Drive API v3 | File read/write via OAuth token — no API key needed |
| Google Identity Services | OAuth 2.0 sign-in |
| SheetJS (xlsx.js) | Excel export only |
| GitHub Pages | Free hosting |

## 🧪 Tests (development only)

The app itself still needs no build. Tests need Node 20+:

```
npm install
npx playwright install chromium
npm run lint          # inline handlers resolve, CDN assets pinned with SRI
npm run test:unit     # financial formulas vs an independent reference model, property-based
npm run test:e2e      # browser journeys (desktop + mobile) against an in-memory fake Google Drive
npm run test:coverage # V8 coverage of script.js
```

No real Google account or financial data is used by any test. See `docs/engineering/`.

---

## 🛠 Troubleshooting

| Problem | Fix |
|---|---|
| Sign-in popup blocked | Allow popups for the site in your browser — the app now says so when it happens |
| Phone shows Google "400. That's an error … malformed" | Open the site directly in Chrome/Safari (not inside WhatsApp, Gmail etc.), close old Google sign-in tabs and try again; if an Incognito tab works, check Settings → Client ID, then clear the browser's google.com site data |
| "Google session expired" bar | Google tokens last about an hour. Tap **Continue** to reconnect — unsaved changes are kept — then Save |
| Sign-in fails with origin error | Add `https://naveensomalapuri.github.io` to **Authorized JavaScript origins** in Google Cloud Console |
| Create error / master.json not found | Check the Master JSON File ID in Settings and that your account can open the file |
| "File changed on Drive" warning on Save | The file was saved from another device/tab after you loaded it. Choose No, then Discard to reload the latest copy, or Yes to overwrite it |
| File not found on load | Check the Folder ID in Settings and ensure you have edit access to that folder |
| Changes not saving | Make sure you are signed in and a file has been loaded (green dot shows in header) |
| Excel export looks plain | Expected — the export is a freshly generated file; use it for viewing or printing |
