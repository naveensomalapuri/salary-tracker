// ── CONFIG ────────────────────────────────────────────────────────────────
const DEFAULT_CLIENT_ID = '802226109271-praqff3gi21a2i90mp78bmn6a7999s9m.apps.googleusercontent.com';
const DEFAULT_MASTER_ID = '1HNzAmH7cP7CRMtQyb8XkkyB0ttkNKicw';
const DEFAULT_FOLDER_ID = '1FpSq1CKfMec2P3p15C8U7HFYgK-HLiNE';

let CLIENT_ID      = localStorage.getItem('st_client_id')  || DEFAULT_CLIENT_ID;
let MASTER_FILE_ID = localStorage.getItem('st_master_id')  || DEFAULT_MASTER_ID;
let DEST_FOLDER_ID = localStorage.getItem('st_folder_id')  || DEFAULT_FOLDER_ID;

const SCOPES = 'https://www.googleapis.com/auth/drive';
const MONTHS = ['January','February','March','April','May','June',
                'July','August','September','October','November','December'];

let tokenClient, accessToken, tokenExpiresAt = 0;
let signedIn      = false;  // true after the first token; later tokens are silent refreshes
let currentMonth  = { month: new Date().getMonth(), year: new Date().getFullYear() };
let pickerMonth   = { ...currentMonth };
let currentTab    = 'dashboard';
let currentFileId = null;
let currentFileModified = null;  // Drive modifiedTime when we last loaded/saved — fallback conflict signal
// Drive's content version of the open month when we last loaded/saved it ({ headRevisionId, md5Checksum }).
// Drive v3 has no conditional (compare-and-swap) write, so Save re-reads this just before
// writing and asks before overwriting a newer version (docs/research/V2_RESEARCH.md §1).
let currentFileRev = null;
let prevMonth     = null;   // { label, totals } of the previous month's file, for the dashboard comparison
let hasChanges    = false;
let changeSeq     = 0;      // bumps on every edit — a save only clears "unsaved" if nothing changed meanwhile
// Bumps whenever the month / session context changes (month switch, sign-out). Async load
// work captures it at start and drops its result if it changed, so a slow load of March can
// never bind March's file or rows to April (BUG-004).
let loadSeq       = 0;
let loadInFlight  = null;   // { seq, promise } — collapses double taps into one load (BUG-003)
const isStale = seq => seq !== loadSeq;
// File name → promise of an in-progress create. Any load of that month waits for it and
// searches again, so a stale load's create can't race a fresh one into a duplicate file.
const creatingFiles = new Map();
// Carry-over whose source rows still need marking Migrated once the user saves this month
// (set when carried rows arrived on top of unsaved edits). { seq, id, name, data }
let pendingCarrySource = null;
// >0 while a carry-over's source month is being marked Migrated: this month is already
// saved, so leaving now would re-carry (duplicate) the rows on the next load
let carrySourceSaving = 0;
let addRowContext  = null;
let gisLoaded     = false;

// All data and schemas come from Drive — nothing hardcoded here
let data           = {};
let SCHEMAS        = {};
let SCHEMAS_MASTER = {};   // Persistent cache — survives row deletion

// ── CANONICAL SCHEMA DEFINITIONS ─────────────────────────────────────────
// Each section has a fixed, authoritative schema. This means schemas NEVER
// depend on rows existing in the data, eliminating the "empty section falls
// back to wrong sibling schema" bug. master.json drives select option values
// but NOT the column structure.
const CANONICAL_SCHEMAS = {
  income: [
    { key:'sno',             label:'#',                  type:'sno' },
    { key:'source',          label:'Source',             type:'text' },
    { key:'category',        label:'Category',           type:'text' },
    { key:'paymentMode',     label:'Payment Mode',       type:'select', opts:[] },
    { key:'accountReceived', label:'Account Received',   type:'select', opts:[] },
    { key:'dateReceived',    label:'Date Received',      type:'date' },
    { key:'amount',          label:'Amount (₹)',         type:'number' },
    { key:'status',          label:'Status',             type:'select', opts:['Delayed','Paid','Pending'] },
    { key:'month',           label:'Month',              type:'text' },
    { key:'remarks',         label:'Remarks',            type:'text' },
  ],
  savings: [
    { key:'sno',          label:'#',               type:'sno' },
    { key:'source',       label:'Source',          type:'text' },
    { key:'category',     label:'Category',        type:'text' },
    { key:'paymentMode',  label:'Payment Mode',    type:'select', opts:[] },
    { key:'accountUsed',  label:'Account Used',    type:'select', opts:[] },
    { key:'date',         label:'Date',            type:'date' },
    { key:'amount',       label:'Amount (₹)',      type:'number' },
    { key:'targetAmount', label:'Target Amount (₹)',type:'number' },
    { key:'status',       label:'Status',          type:'select', opts:['Pending','Saved','Withdrawn'] },
    { key:'remarks',      label:'Remarks',         type:'text' },
  ],
  fixed: [
    { key:'sno',             label:'#',                   type:'sno' },
    { key:'source',          label:'Source',              type:'text' },
    { key:'loanNumber',      label:'Loan Number',         type:'text' },
    { key:'totalLoanAmount', label:'Total Loan Amount (₹)',type:'number' },
    { key:'category',        label:'Category',            type:'text' },
    { key:'paymentMode',     label:'Payment Mode',        type:'select', opts:[] },
    { key:'accountUsed',     label:'Account Used',        type:'select', opts:[] },
    { key:'transferTo',      label:'Card Bill / Transfer To', type:'select', opts:[] },
    { key:'dateToPay',       label:'Date To Pay',         type:'text' },
    { key:'dateStart',       label:'Date Start',          type:'date' },
    { key:'dateEnd',         label:'Date End',            type:'date' },
    { key:'datePaid',        label:'Date Paid',           type:'date' },
    { key:'amount',          label:'Amount (₹)',          type:'number' },
    { key:'status',          label:'Status',              type:'select', opts:['Delayed','Paid','Pending'] },
    { key:'pendingAmount',   label:'Pending Amount (₹)',  type:'number' },
    { key:'interestRate',    label:'Interest Rate',       type:'text' },
    { key:'remarks',         label:'Remarks',             type:'text' },
  ],
  semifixed: [
    { key:'sno',           label:'#',                  type:'sno' },
    { key:'source',        label:'Source',             type:'text' },
    { key:'loanNumber',    label:'Loan Number',        type:'text' },
    { key:'category',      label:'Category',           type:'text' },
    { key:'paymentMode',   label:'Payment Mode',       type:'select', opts:[] },
    { key:'accountUsed',     label:'Account Used',        type:'select', opts:[] },
    { key:'transferTo',      label:'Card Bill / Transfer To', type:'select', opts:[] },
    { key:'dateToPay',     label:'Date To Pay',        type:'text' },
    { key:'dateStart',     label:'Date Start',         type:'date' },
    { key:'dateEnd',       label:'Date End',           type:'date' },
    { key:'datePaid',      label:'Date Paid',          type:'date' },
    { key:'amount',        label:'Amount (₹)',         type:'number' },
    { key:'status',        label:'Status',             type:'select', opts:['Delayed','Paid','Pending'] },
    { key:'pendingAmount', label:'Pending Amount (₹)', type:'number' },
    { key:'interestRate',  label:'Interest Rate',      type:'text' },
    { key:'remarks',       label:'Remarks',            type:'text' },
  ],
  variable: [
    { key:'sno',         label:'#',             type:'sno' },
    { key:'source',      label:'Source',        type:'text' },
    { key:'date',        label:'Date',          type:'date' },
    { key:'category',    label:'Category',      type:'text' },
    { key:'subcategory', label:'Subcategory',   type:'text' },
    { key:'paymentMode', label:'Payment Mode',  type:'select', opts:[] },
    { key:'accountUsed', label:'Account Used',  type:'select', opts:[] },
    { key:'transferTo',     label:'Card Bill / Transfer To', type:'select', opts:[] },
    { key:'description', label:'Description',   type:'textarea' },
    { key:'amount',      label:'Amount (₹)',    type:'number' },
    { key:'month',       label:'Month',         type:'text' },
    { key:'status',      label:'Status',        type:'select', opts:['Delayed','Paid','Pending'] },
    { key:'remarks',     label:'Remarks',       type:'text' },
  ],
  unexpected: [
    { key:'sno',         label:'#',             type:'sno' },
    { key:'source',      label:'Source',        type:'text' },
    { key:'date',        label:'Date',          type:'date' },
    { key:'category',    label:'Category',      type:'text' },
    { key:'subcategory', label:'Subcategory',   type:'text' },
    { key:'paymentMode', label:'Payment Mode',  type:'select', opts:[] },
    { key:'accountUsed', label:'Account Used',  type:'select', opts:[] },
    { key:'transferTo',     label:'Card Bill / Transfer To', type:'select', opts:[] },
    { key:'description', label:'Description',   type:'textarea' },
    { key:'amount',      label:'Amount (₹)',    type:'number' },
    { key:'month',       label:'Month',         type:'text' },
    { key:'status',      label:'Status',        type:'select', opts:['Delayed','Paid','Pending'] },
    { key:'remarks',     label:'Remarks',       type:'text' },
  ],
  lending: [
    { key:'sno',             label:'#',                  type:'sno' },
    { key:'personName',      label:'Person Name',        type:'text' },
    { key:'type',            label:'Type',               type:'select', opts:['Borrowed','Lent'] },
    { key:'mode',            label:'Mode',               type:'select', opts:[] },
    { key:'dateGiven',       label:'Date Given',         type:'date' },
    { key:'dueDate',         label:'Due Date',           type:'date' },
    { key:'interestRate',    label:'Interest Rate',      type:'text' },
    { key:'amount',          label:'Amount (₹)',         type:'number' },
    { key:'returned',        label:'Returned (₹)',       type:'number' },
    { key:'balance',         label:'Balance (₹)',        type:'readonly' },
    { key:'status',          label:'Status',             type:'select', opts:['Delayed','Fully Paid','Partially Paid'] },
    { key:'accountUsed',     label:'Account Used',       type:'select', opts:[] },
    { key:'remarks',         label:'Remarks',            type:'text' },
    { key:'contactRelation', label:'Contact / Relation', type:'text' },
  ],
  nextmonth: [
    { key:'sno',           label:'#',             type:'sno' },
    { key:'source',        label:'Source',        type:'text' },
    { key:'date',          label:'Date Spent',    type:'date' },
    { key:'category',      label:'Category',      type:'text' },
    { key:'paymentMode',   label:'Payment Mode',  type:'select', opts:[] },
    { key:'accountUsed',   label:'Account Used',  type:'select', opts:[] },
    { key:'description',   label:'Description',   type:'textarea' },
    { key:'amount',        label:'Amount (₹)',    type:'number' },
    { key:'targetSection', label:'Apply To',      type:'select', opts:['Fixed','Semi Fixed','Unexpected','Variable'] },
    { key:'status',        label:'Status',        type:'select', opts:['Migrated','Staged'] },
    { key:'remarks',       label:'Remarks',       type:'text' },
  ],
};

// Maps a nextmonth row's stored "Apply To" value to the canonical section key.
// "Semi Fixed" stays the STORED value (every app version reads it); the screen shows it as
// "Bills & Utilities" (targetLabel). The new name is still understood if a file holds it.
const NEXTMONTH_TARGET_MAP = {
  'Variable':   'variable',
  'Unexpected': 'unexpected',
  'Fixed':      'fixed',
  'Semi Fixed': 'semifixed',
  'Bills & Utilities': 'semifixed',
};
// What an "Apply To" value is called on screen (the stored value is unchanged)
function targetLabel(v) {
  return sameText(v, 'Semi Fixed') || sameText(v, 'Bills & Utilities') ? 'Bills & Utilities' : v;
}

// Default dropdown options merged into every paymentMode / accountUsed select across the app.
// User-entered values from data are merged in too (they appear first in the dropdown).
// Payment Mode = HOW you paid. Methods only: a specific card (e.g. "RBL Credit Card") is an
// account — it is listed under Account Used (DEFAULT_CREDIT_CARDS). A debit card spends from its
// bank account, so the account is the bank (e.g. "SBI") and the mode is "Debit Card".
// Values already saved in a table stay in that table's list, and a row always shows its own
// saved value (even one no longer offered), so no saved entry loses its value.
const DEFAULT_PAYMENT_MODES = [
  'Auto Debit',
  'Cash',
  'Cheque',
  'Credit Card',
  'Debit Card',
  'Demand Draft',
  'EMI',
  'IMPS',
  'NEFT',
  'Net Banking',
  'RTGS',
  'UPI',
  'UPI - BHIM',
  'UPI - Google Pay',
  'UPI - Paytm',
  'UPI - PhonePe',
];

const DEFAULT_ACCOUNTS = [
  'HDFC Bank',
  'ICICI Bank',
  'SBI',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'IDFC First Bank',
  'Yes Bank',
  'IndusInd Bank',
  'Bank of Baroda',
  'Punjab National Bank',
  'Canara Bank',
  'Union Bank',
  'Federal Bank',
  'IDBI Bank',
  'RBL Bank',
  'AU Small Finance Bank',
  'Bandhan Bank',
  'DBS Bank',
  'HSBC',
  'Standard Chartered',
  'Citibank',
];

// Account Used = WHICH account paid: your banks, plus credit cards (each card is its own account)
const DEFAULT_CREDIT_CARDS = [
  'American Express',
  'Axis Credit Card',
  'HDFC Credit Card',
  'ICICI Credit Card',
  'IDFC Credit Card',
  'IndusInd Credit Card',
  'Kotak Credit Card',
  'RBL Credit Card',
  'SBI Credit Card',
  'Yes Bank Credit Card',
];
// Every dynamic dropdown is shown A→Z (case-insensitive; "UPI - BHIM" after "UPI")
function alphaSort(list) { return [...list].sort((a, b) => String(a).localeCompare(String(b), 'en', { sensitivity: 'base', numeric: true })); }

// Field-key → default options list. Applied across all sections during schema hydration.
const FIELD_DEFAULTS = {
  paymentMode:     DEFAULT_PAYMENT_MODES,
  mode:            DEFAULT_PAYMENT_MODES,   // lending uses 'mode'
  accountUsed:     DEFAULT_ACCOUNTS,
  accountReceived: DEFAULT_ACCOUNTS,
};

// ── ICONS ─────────────────────────────────────────────────────────────────
// Inline SVG line icons (Lucide-style, 24×24, stroked with currentColor so they follow theme/button colours).
const ICONS = {
  wallet:      '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  lightbulb:   '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  settings:    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  calendar:    '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  user:        '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  moon:        '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun:         '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  x:           '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check:       '<path d="M20 6 9 17l-5-5"/>',
  plus:        '<path d="M5 12h14"/><path d="M12 5v14"/>',
  trash:       '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  cloudUpload: '<path d="M12 13v8"/><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="m8 17 4-4 4 4"/>',
  sheet:       '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
  edit:        '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/>',
  clipboard:   '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  save:        '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight:'<path d="m9 18 6-6-6-6"/>',
  repeat:      '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  alignLeft:   '<path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  alertCircle: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  info:        '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  folderOpen:  '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  filePlus:    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="M12 18v-6"/>',
  users:       '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  clock:       '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  list:        '<path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/>',
  arrowRightCircle: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="m12 16 4-4-4-4"/>',
  creditCard:  '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
  bank:        '<path d="M3 22h18"/><path d="M6 18v-7"/><path d="M10 18v-7"/><path d="M14 18v-7"/><path d="M18 18v-7"/><path d="M12 2 20 7H4z"/>',
  arrowUp:     '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  arrowDown:   '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  search:      '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  bell:        '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
  chartBar:    '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M7 16h8"/><path d="M7 11h12"/><path d="M7 6h3"/>',
  trendingUp:  '<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>',
  trendingDown:'<path d="M16 17h6v-6"/><path d="m22 17-8.5-8.5-5 5L2 7"/>',
  history:     '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  target:      '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  gauge:       '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  download:    '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
  home:        '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
};
function icon(name, cls = '') {
  return `<svg class="ico${cls ? ' '+cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}
// Static markup uses <i data-icon="name" class="..."></i> placeholders — swap them for SVGs
function hydrateIcons(root = document) {
  root.querySelectorAll('i[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon, el.className); });
}

// ── SCHEMA BUILDER ────────────────────────────────────────────────────────
// Uses canonical schemas as the structural backbone.
// Hydrates select options (except status) from actual master.json data values.
// This means schemas are ALWAYS correct even when sections are empty.
const SPENDING_SECTIONS = ['fixed', 'semifixed', 'variable', 'unexpected', 'nextmonth'];
function buildSchemasFromData(masterObj) {
  const sections = ['income','savings','fixed','semifixed','variable','unexpected','lending','nextmonth'];

  SCHEMAS = {};

  sections.forEach(section => {
    const rows = masterObj[section] || [];
    // Deep-clone canonical schema so we can safely mutate opts
    const schema = JSON.parse(JSON.stringify(CANONICAL_SCHEMAS[section] || [{ key:'sno', label:'#', type:'sno' }]));

    // Hydrate dynamic select options from data (skip fixed-opts columns: status, lending type, nextmonth's targetSection)
    schema.forEach(col => {
      if (col.type !== 'select') return;
      if (col.key === 'targetSection') { col.opts = [...(col.opts || [])].sort((a, b) => targetLabel(a).localeCompare(targetLabel(b), 'en', { sensitivity: 'base', numeric: true })); return; }   // A→Z as shown
      if (col.key === 'status' || col.key === 'type') { col.opts = alphaSort(col.opts || []); return; }   // every dropdown A→Z

      // Start with values already used in this section's rows (user's most-used appear first)
      const userVals = rows.length > 0
        ? [...new Set(rows.map(r => r[col.key]).filter(v => v && v !== ''))]
        : [];
      // Merge in hardcoded defaults for known fields (paymentMode, accountUsed, etc.)
      // expenses can be paid by credit card; income, savings and lending use bank accounts
      const defaults = col.key === 'accountUsed' && SPENDING_SECTIONS.includes(section)
        ? [...DEFAULT_ACCOUNTS, ...DEFAULT_CREDIT_CARDS] : (FIELD_DEFAULTS[col.key] || []);
      const merged   = alphaSort([...new Set([...userVals, ...defaults])]);
      if (merged.length > 0) col.opts = merged;
    });

    SCHEMAS[section] = schema;
  });

  // nextmonth never lives in master.json. In addition to defaults already applied above,
  // also pull paymentMode / accountUsed values used in OTHER sections so user-custom values are picked up.
  if (SCHEMAS.nextmonth) {
    SCHEMAS.nextmonth.forEach(col => {
      if (col.type !== 'select') return;
      if (col.key !== 'paymentMode' && col.key !== 'accountUsed') return;
      const altKey = (col.key === 'accountUsed') ? 'accountReceived' : null;
      const values = new Set(col.opts || []);
      sections.forEach(s => {
        if (s === 'nextmonth') return;
        (masterObj[s] || []).forEach(r => {
          if (r[col.key])           values.add(r[col.key]);
          if (altKey && r[altKey])  values.add(r[altKey]);
        });
      });
      if (values.size > 0) col.opts = alphaSort([...values]);
    });
  }

  // Cache a deep copy so empty-section schemas survive row deletion
  SCHEMAS_MASTER = JSON.parse(JSON.stringify(SCHEMAS));
}


// ── SIGN IN ───────────────────────────────────────────────────────────────
// Google's sign-in window must be opened *inside* the user's tap: phone browsers block or
// mishandle a popup opened later (e.g. once a script finishes downloading). So the GIS script
// is preloaded when the page opens, and the token is requested synchronously in the click.
let tokenClientFor = '';      // client id the current token client was built with
let pendingSignIn  = false;   // a tap arrived before GIS finished loading
let sessionTimer   = null;
function gisReady() { return typeof google !== 'undefined' && !!(google.accounts && google.accounts.oauth2); }
function handleGoogleSignIn() {
  if (!CLIENT_ID) { openSettingsModal(); return; }
  if (ensureTokenClient()) { requestToken(); return; }
  // GIS isn't loaded yet (slow network): request as soon as it is
  pendingSignIn = true;
  showToast('Loading Google Sign-In...','info');
  loadGIS();
}
function loadGIS() {
  if (gisReady()) { onGisReady(); return; }
  if (gisLoaded) return;            // already downloading
  gisLoaded = true;
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.async = true;
  s.onload  = onGisReady;
  s.onerror = () => {
    gisLoaded = false;
    if (pendingSignIn) { pendingSignIn = false; showToast('Network error loading Google API','error'); }
  };
  document.head.appendChild(s);
}
function ensureTokenClient() {
  if (!gisReady()) return false;
  if (tokenClient && tokenClientFor === CLIENT_ID) return true;
  try {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope: SCOPES, callback: onTokenResponse, error_callback: onTokenError
    });
    tokenClientFor = CLIENT_ID;
    return true;
  } catch(e) { showToast('Error: '+e.message,'error'); return false; }
}
function onGisReady() {
  if (!pendingSignIn || !ensureTokenClient()) return;
  pendingSignIn = false;
  requestToken();
}
function requestToken() {
  // login_hint asks Google to renew the same account instead of offering another one
  const opts = signedInEmail ? { prompt:'', login_hint: signedInEmail } : { prompt:'' };
  try { tokenClient.requestAccessToken(opts); return true; }
  catch(e) { showToast('Error: '+e.message,'error'); return false; }
}
// The sign-in window itself failed (no token response is sent in these cases)
function onTokenError(err) {
  const type = err && err.type;
  finishRefresh(new Error(SESSION_EXPIRED_MSG));
  if (type === 'popup_failed_to_open')
    showToast('The Google sign-in window was blocked. Allow pop-ups for this site, then tap again.','error');
  else if (type === 'popup_closed')
    showToast('Sign-in window closed before finishing.','info');
  else
    showToast('Sign-in error: ' + ((err && (err.message || type)) || 'unknown'),'error');
}
function onTokenResponse(resp) {
  if (resp.error) { finishRefresh(new Error(SESSION_EXPIRED_MSG)); showToast('Sign-in failed: '+resp.error,'error'); return; }
  // A renewal (expired session, or "Continue") can come back for a DIFFERENT Google account,
  // e.g. on a phone with several accounts. That account can't see this tracker's files, so
  // every read would answer 404 ("not found"). Check the account before using the token.
  if (signedIn && signedInEmail) {
    const seq = ++tokenCheckSeq;
    fetchAccountEmail(resp.access_token).then(email => {
      if (seq !== tokenCheckSeq || !signedIn) return;
      if (email && email !== signedInEmail) {
        const err = new Error(`Google signed in as ${email}, but this tracker's files belong to ${signedInEmail}. ` +
          `Tap "Continue" and choose ${signedInEmail} — unsaved changes are kept.`);
        if (refreshWaiter) finishRefresh(err); else showSessionExpired();
        showToast(err.message, 'error');
        return;
      }
      adoptToken(resp);   // same account (or it couldn't be checked — Drive still only opens files this account can read)
    });
    return;
  }
  adoptToken(resp);
}
function adoptToken(resp) {
  accessToken = resp.access_token;
  // Google tokens expire in 3600s; treat them as expired 5 min early to be safe
  tokenExpiresAt = Date.now() + ((resp.expires_in || 3600) - 300) * 1000;
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(showSessionExpired, tokenExpiresAt - Date.now());
  document.getElementById('sessionBar').hidden = true;
  if (refreshWaiter) { finishRefresh(null); return; }       // renewed inside a tap: the waiting request carries on
  // A reconnect reuses this callback — only run the sign-in flow once,
  // otherwise it would reload the month file and wipe unsaved edits.
  if (signedIn) { showToast('Reconnected to Google Drive','success'); return; }
  signedIn = true;
  const token = accessToken;
  fetchAccountEmail(token).then(email => { if (signedIn && accessToken === token) signedInEmail = email; });
  onSignedIn();
}
// The Google account a token belongs to ('' if it can't be told — never blocks anything)
let signedInEmail = '';
let tokenCheckSeq = 0;
async function fetchAccountEmail(token) {
  try {
    const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { 'Authorization': 'Bearer ' + token } });
    if (!r.ok) return '';
    return String((await r.json()).user?.emailAddress || '').toLowerCase();
  } catch (_) { return ''; }
}

// Called before every Drive request. An expired token is renewed only while the current
// tap still counts as a user action (then Google's window may open — e.g. the Save tap or a
// "Yes" in a dialog); otherwise the request fails, a "Continue" bar asks for a tap, and
// unsaved edits are untouched. A popup the user never tapped for is never opened.
const SESSION_EXPIRED_MSG = 'Your Google session expired. Tap "Continue" to reconnect — unsaved changes are kept.';
let refreshWaiter = null;
function ensureFreshToken() {
  if (!signedIn || !accessToken) return Promise.reject(new Error('Not signed in'));
  if (Date.now() < tokenExpiresAt) return Promise.resolve();
  if (refreshWaiter) return refreshWaiter.promise;            // one renewal for concurrent calls
  const inTap = typeof navigator !== 'undefined' && navigator.userActivation && navigator.userActivation.isActive;
  if (inTap && ensureTokenClient()) {
    let res, rej;
    const promise = new Promise((a, b) => { res = a; rej = b; });
    refreshWaiter = { promise, res, rej, timer: setTimeout(() => finishRefresh(new Error(SESSION_EXPIRED_MSG)), 120000) };
    if (!requestToken()) finishRefresh(new Error(SESSION_EXPIRED_MSG));
    return promise;
  }
  showSessionExpired();
  return Promise.reject(new Error(SESSION_EXPIRED_MSG));
}
function finishRefresh(err) {
  const w = refreshWaiter;
  if (!w) return;
  refreshWaiter = null;
  clearTimeout(w.timer);
  if (err) { showSessionExpired(); w.rej(err); } else w.res();
}
function showSessionExpired() {
  if (!signedIn) return;
  const bar = document.getElementById('sessionBar');
  const wasHidden = bar.hidden;
  bar.hidden = false;
  if (wasHidden && bar.scrollIntoView) {                     // it may be above the visible area
    bar.scrollIntoView({ block: 'nearest' });
    const btn = bar.querySelector('button'), active = document.activeElement;
    // only take focus if nothing has it (a background check must not pull focus from what you're typing in)
    if (btn && (!active || active === document.body)) btn.focus({ preventScroll: true });
  }
}
function reconnectGoogle() {
  if (ensureTokenClient()) requestToken();
  else { pendingSignIn = true; loadGIS(); }
}
function onSignedIn() {
  document.getElementById('splash').style.display='none';
  document.getElementById('app').classList.add('visible');
  updateMonthDisplay();
  switchTab('dashboard');
  showToast('Signed in!','success');
  // Auto-load current month file
  loadOrCreateCurrentMonth();
}
async function signOut() {
  const msg = hasChanges
    ? 'You have unsaved changes. Sign out anyway?'
    : 'Sign out?';
  const ok = await showConfirmModal('Sign Out', msg);
  if (!ok) return;
  if (accessToken && typeof google!=='undefined') google.accounts.oauth2.revoke(accessToken,()=>{});
  loadSeq++;
  accessToken=null; tokenExpiresAt=0; signedIn=false; signedInEmail=''; tokenCheckSeq++;
  currentFileId=null; currentFileModified=null; currentFileRev=null;
  clearTimeout(sessionTimer); document.getElementById('sessionBar').hidden = true;
  finishRefresh(new Error('Not signed in'));
  hasChanges=false;
  document.getElementById('syncBar').classList.remove('visible');
  resetData();
  resetPlanState();
  clearSessionDom();
  document.getElementById('splash').style.display='flex';
  document.getElementById('app').classList.remove('visible');
}

// Warn before closing/reloading the tab if there are unsaved edits
window.addEventListener('beforeunload', (e) => {
  if (hasChanges || carrySourceSaving > 0 || nextSyncBusy > 0) { e.preventDefault(); e.returnValue = ''; }
});

// ── DRIVE REST API ────────────────────────────────────────────────────────
const H = () => ({ 'Authorization':'Bearer '+accessToken });

// Transient Drive failures (a dropped connection, 429, 5xx, or a 403 that Google marks as a
// rate limit) are retried with exponential backoff + jitter, as Google's Drive guide advises.
// READS ONLY. Writes are never retried: a delayed retry of an older save could land after a
// newer save and silently overwrite it (independent review of PR #4), and retrying a create
// could make a duplicate month file. A failed save keeps the edits unsaved and says so.
const DRIVE_RETRIES = 3;
let driveRetryBaseMs = 400;   // first wait ≈ 0.4 s, then 0.8 s, 1.6 s (+ up to 0.25 s jitter)
async function isTransientDriveError(r) {
  if ([429, 500, 502, 503, 504].includes(r.status)) return true;
  if (r.status !== 403) return false;
  try {
    const e = await r.clone().json();
    return (e.error?.errors || []).some(x => /rateLimitExceeded|userRateLimitExceeded/.test(x.reason || ''));
  } catch (_) { return false; }
}
async function driveFetch(url, opts = {}) {
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), ...H() } }); }
    catch (e) { if (attempt >= DRIVE_RETRIES) throw e; }          // network error
    // 401: the token was revoked or is invalid before its expiry time — offer "Continue" (CERT-DRIVE-1)
    if (r && r.status === 401) { showSessionExpired(); return r; }
    if (r && (r.ok || attempt >= DRIVE_RETRIES || !(await isTransientDriveError(r)))) return r;
    await new Promise(res => setTimeout(res, driveRetryBaseMs * 2 ** attempt + Math.random() * 250));
    await ensureFreshToken();
  }
}
// A value inside a Drive query string literal: \ and ' escaped (Drive search syntax)
function qStr(v) { return String(v ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }
// Drive file and folder IDs are letters, digits, - and _ (SEC-V2-03)
const DRIVE_ID_RE = /^[A-Za-z0-9_-]{6,}$/;
async function driveList(q) {
  await ensureFreshToken();
  const p = new URLSearchParams({ q, fields:'files(id,name,mimeType,modifiedTime)', pageSize:'10' });
  const r = await driveFetch('https://www.googleapis.com/drive/v3/files?'+p);
  if (!r.ok) throw new Error('List failed: '+r.status);
  return (await r.json()).files || [];
}
// A Drive 404 means the file is deleted OR the signed-in account can't read it (Google's
// Drive docs) — so errors name the file that failed and never claim it's simply missing.
function driveAccessError(status, label, action) {
  const who = signedInEmail ? ` (${signedInEmail})` : '';
  const hint = label === 'master.json'
    ? ` Check the master.json File ID in Settings and that you're signed in with the Google account that owns it.`
    : ` Check that you're signed in with the Google account that owns it.`;
  const msg = status === 404
    ? `${label} can't be opened (404): Google Drive says it's deleted or not shared with the signed-in account${who}.${hint}`
    : `Access denied (403) to ${label}: the signed-in Google account${who} doesn't have ${action} access.${hint}`;
  const err = new Error(msg); err.status = status; return err;
}
function driveBusyError(status, label) {
  const err = new Error(`Google Drive is busy right now (${status}) and ${label} couldn't be reached. Wait a minute and try again.`);
  err.status = status; return err;
}
async function driveDownloadText(fileId, label = 'Drive file') {
  await ensureFreshToken();
  if (!accessToken) throw new Error('Not authenticated');

  const baseUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`;

  // Try 1: standard download (owned files)
  const r1 = await driveFetch(`${baseUrl}?alt=media&supportsAllDrives=true`);
  if (r1.ok) return r1.text();

  // Try 2, only for a 403: with acknowledgeAbuse (shared files that trigger the virus-scan warning)
  let r2 = r1;
  if (r1.status === 403) {
    r2 = await driveFetch(`${baseUrl}?alt=media&acknowledgeAbuse=true&supportsAllDrives=true`);
    if (r2.ok) return r2.text();
  }

  // Both failed — surface a clear error
  if (r2.status === 403 && await isTransientDriveError(r2)) throw driveBusyError(r2.status, label);   // a rate limit, not a permission problem
  let msg = 'HTTP ' + r2.status;
  try { const e = await r2.json(); msg = e.error?.message || msg; } catch(_){}

  if (r2.status === 404 || r2.status === 403) throw driveAccessError(r2.status, label, 'read');
  throw new Error('Download failed: ' + msg);
}
const FILE_VERSION_FIELDS = 'id,name,modifiedTime,version,headRevisionId,md5Checksum';
// Content-version fields of a file (headRevisionId and md5Checksum exist for binary/JSON files)
async function driveGetFileMeta(fileId, label = 'Drive file') {
  await ensureFreshToken();
  const r = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=modifiedTime,version,headRevisionId,md5Checksum&supportsAllDrives=true`);
  if (r.status === 403 && await isTransientDriveError(r)) throw driveBusyError(r.status, label);
  if (r.status === 404 || r.status === 403) throw driveAccessError(r.status, label, 'read');
  if (!r.ok) throw new Error('Metadata fetch failed: '+r.status);
  return r.json();
}
function revOf(meta) {
  if (!meta || !(meta.headRevisionId || meta.md5Checksum)) return null;
  return { headRevisionId: meta.headRevisionId || null, md5Checksum: meta.md5Checksum || null };
}
// Did the file's CONTENT change since `knownRev`/`knownModified`? headRevisionId changes on every
// content upload (not on renames/sharing, unlike `version`); md5Checksum and then modifiedTime
// are fallbacks when a field is missing.
function fileChangedSince(remote, knownRev, knownModified) {
  if (knownRev && knownRev.headRevisionId && remote.headRevisionId) return remote.headRevisionId !== knownRev.headRevisionId;
  if (knownRev && knownRev.md5Checksum && remote.md5Checksum) return remote.md5Checksum !== knownRev.md5Checksum;
  return !!(knownModified && remote.modifiedTime && remote.modifiedTime !== knownModified);
}
async function driveGetModifiedTime(fileId) {
  await ensureFreshToken();
  const r = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=modifiedTime&supportsAllDrives=true`);
  if (!r.ok) throw new Error('Metadata fetch failed: '+r.status);
  return (await r.json()).modifiedTime || null;
}
async function driveUploadJson(fileId, obj, name) {
  await ensureFreshToken();
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({name})], {type:'application/json'}));
  form.append('file',     new Blob([JSON.stringify(obj, null, 2)], {type:'application/json'}));
  // Not retried (see driveFetch): one attempt, and a failure is reported to the caller
  const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=${FILE_VERSION_FIELDS}`, {
    method:'PATCH', headers:H(), body:form
  });
  if (r.status === 403 && await isTransientDriveError(r)) throw driveBusyError(r.status, name);
  if (r.status === 404 || r.status === 403) throw driveAccessError(r.status, name, 'write');
  if (!r.ok) throw new Error('Upload failed: '+r.status+' '+(await r.text()));
  return r.json();
}
async function driveCreateJson(name, obj, folderId) {
  await ensureFreshToken();
  const meta = { name, mimeType:'application/json' };
  if (folderId) meta.parents = [folderId];
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(meta)], {type:'application/json'}));
  form.append('file',     new Blob([JSON.stringify(obj, null, 2)], {type:'application/json'}));
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=' + FILE_VERSION_FIELDS, {
    method:'POST', headers:H(), body:form
  });
  if (!r.ok) throw new Error('Create failed: '+r.status+' '+(await r.text()));
  return r.json();
}

// ── FILE NAMES ────────────────────────────────────────────────────────────
function getFileName() {
  return `${MONTHS[currentMonth.month]}-${currentMonth.year}_Salary_Tracker.json`;
}

// ── LOAD / CREATE MONTH FILE ──────────────────────────────────────────────
function loadOrCreateCurrentMonth() {
  if (!accessToken)    { showToast('Please sign in first','error'); return Promise.resolve(false); }
  if (!MASTER_FILE_ID) { showToast('Set Master JSON File ID in Settings first','error'); openSettingsModal(); return Promise.resolve(false); }
  if (loadInFlight && loadInFlight.seq === loadSeq) return loadInFlight.promise;
  const seq = loadSeq;
  const promise = loadOrCreateMonth(seq).finally(() => {
    if (loadInFlight && loadInFlight.promise === promise) loadInFlight = null;
  });
  loadInFlight = { seq, promise };
  return promise;
}

// Two files with the same month name (e.g. created on two devices) — never picked silently
// (CERT-DRIVE-2): the most recently changed copy is used everywhere, and you are told.
function newestFirst(files) {
  return [...files].sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')));
}
function warnDuplicateFiles(name, n, using = 'Showing the most recently changed one') {
  showToast(`Your Drive folder has ${n} files named ${name} (duplicate). ${using} — the other copy is not changed. Please open Drive and keep only one.`, 'error', 12000, true);
}
async function loadOrCreateMonth(seq) {
  const name = getFileName();
  showToast('Looking for '+name+'...','info');
  try {
    // a sync from this tab may be writing this month right now — read it after that write
    if (nextSyncBusy || saveSyncPending) showToast('Finishing the Next Month sync first…', 'info', 6000);
    await nextSyncIdle();
    if (isStale(seq)) return false;
    while (creatingFiles.has(name)) {
      await creatingFiles.get(name).catch(() => {});
      if (isStale(seq)) return false;
    }
    let q = `name='${name}' and trashed=false and mimeType='application/json'`;
    if (DEST_FOLDER_ID) q += ` and '${qStr(DEST_FOLDER_ID)}' in parents`;
    const files = newestFirst(await driveList(q));
    if (isStale(seq)) return false;

    prevMonth = null;
    let ok;
    if (files.length > 0) {
      showToast('File found! Loading...','success');
      ok = await loadJsonData(files[0].id, seq);
      if (ok && !isStale(seq) && files.length > 1) warnDuplicateFiles(name, files.length);
    } else {
      ok = await createFromMaster(name, seq);
      // another device may have created the same month at the same moment (CERT-DRIVE-2b)
      if (ok && !isStale(seq)) {
        const again = await driveList(q).catch(() => []);
        if (!isStale(seq) && again.length > 1) warnDuplicateFiles(name, again.length, 'Another device created this month at the same time; showing the copy made here');
      }
    }
    // Read the previous month once: it feeds the dashboard comparison and the
    // "Next Month" carry-over — only when this month's file is actually loaded,
    // otherwise carried entries would go into empty data
    if (ok && !isStale(seq)) {
      const prev = await loadPreviousMonth(seq);
      if (prev && !isStale(seq)) await migrateFromPreviousMonth(prev);
    }
    return ok && !isStale(seq);
  } catch(e) {
    if (!isStale(seq)) showToast(e.message,'error');
    console.error(e);
    return false;
  }
}

// Download the previous month's file (if any) and keep its totals for the comparison.
// Returns { id, name, label, data } or null.
async function loadPreviousMonth(seq = loadSeq) {
  let prevM = currentMonth.month - 1;
  let prevY = currentMonth.year;
  if (prevM < 0) { prevM = 11; prevY--; }   // January → previous December
  const name = `${MONTHS[prevM]}-${prevY}_Salary_Tracker.json`;
  try {
    let q = `name='${name}' and trashed=false and mimeType='application/json'`;
    if (DEST_FOLDER_ID) q += ` and '${qStr(DEST_FOLDER_ID)}' in parents`;
    const files = newestFirst(await driveList(q));   // same copy every time if there are duplicates
    if (files.length === 0) return null;   // no previous month file — silent no-op
    if (files.length > 1) warnDuplicateFiles(name, files.length, 'Using the most recently changed one for the comparison and carry-over');   // audit A-8
    // Version BEFORE content (like loadJsonData): a save from another device that lands in
    // between makes the carry-over write skip, instead of overwriting it with older content
    const meta = await driveGetFileMeta(files[0].id, name);
    const prev = { id: files[0].id, name, label: `${MONTHS[prevM]} ${prevY}`,
                   rev: revOf(meta), modified: meta.modifiedTime || null,
                   data: JSON.parse(await driveDownloadText(files[0].id, name)) };
    if (isStale(seq)) return null;
    prevMonth = { label: prev.label, totals: computeTotals(prev.data), rows: { fixed: prev.data.fixed || [], semifixed: prev.data.semifixed || [] } };
    if (currentTab === 'dashboard') switchTab('dashboard');
    return prev;
  } catch (e) {
    console.error('Previous month error:', e);
    if (!isStale(seq)) showToast('Could not read previous month: ' + e.message, 'error');
    return null;
  }
}

// Migrate entries staged in the previous month's file into the current month's
// target section (Variable / Unexpected / Fixed / SemiFixed).
// The current month is saved FIRST, then source entries are flipped to "Migrated",
// so an interruption can never lose entries. Each carried row remembers its source
// _id, so a retry after a partial failure won't duplicate it.
// Next Month row ids, decided in ONE place for both the page (monthDataFrom) and carry-over, so a
// staged row has the same id however it is read (final review): rows already carried/settled keep
// their ids first; a staged row without a usable id gets one from its content (not its position);
// a repeated id gets the first free suffix _2, _3 …
function canonicalNextmonthIds(rows) {
  const ok = id => typeof id === 'string' && /^[\w-]+$/.test(id);
  const taken = new Set(rows.filter(r => r && ok(r._id)).map(r => r._id)), used = new Set();
  const staged = r => sameText(r.status, 'Staged');
  [...rows.filter(r => r && !staged(r)), ...rows.filter(r => r && staged(r))].forEach(r => {
    let id = ok(r._id) ? r._id : 'nextmonth_h' + stableRowHash([r.source, r.amount, r.date, r.targetSection, r.category]);
    if (used.has(id)) { let m = 2; while (taken.has(`${id}_${m}`) || used.has(`${id}_${m}`)) m++; id = `${id}_${m}`; }
    used.add(id); r._id = id;
  });
  return rows;
}
// Short, stable id fragment for a row (FNV-1a over its JSON) — the same input always gives the same id
function stableRowHash(parts) {
  let h = 0x811c9dc5;
  for (const ch of JSON.stringify(parts)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
// The section a staged Next Month row goes to — matched like status is: case and stray spaces
// don't matter (DEFECT-06); anything unknown goes to Variable
function nextmonthTargetKey(src) {
  return NEXTMONTH_TARGET_MAP[Object.keys(NEXTMONTH_TARGET_MAP).find(k => sameText(k, src.targetSection))] || 'variable';
}
// Carried rows whose Apply To isn't one the app knows (typed into a file by hand, or from a newer
// version) still go to Variable — but never silently: the message names them.
function unknownTargetNote(rows) {
  const odd = rows.filter(r => String(r.targetSection ?? '').trim() !== '' && !Object.keys(NEXTMONTH_TARGET_MAP).some(k => sameText(k, r.targetSection)));
  if (!odd.length) return '';
  const one = odd.length === 1, vals = [...new Set(odd.map(r => `"${String(r.targetSection).trim()}"`))];
  return ` ${odd.map(r => `"${r.source || 'an entry'}"`).join(', ')} had an Apply To the app doesn't recognise (${vals.join(', ')}), so ${one ? 'it was' : 'they were'} added to Variable — move ${one ? 'it' : 'them'} if that's wrong.`;
}
// The row a staged Next Month entry becomes in the next month (status Pending — it is not paid yet).
// One builder for both ways an entry moves: opening the next month, and saving this one.
function carriedRowFrom(src, targetKey, fromLabel, targetMonthIdx) {
  const row = {
    _id:            targetKey + '_' + Date.now() + '_' + Math.random().toString(36).slice(2,6),
    source:         src.source || '',
    category:       src.category || '',
    paymentMode:    src.paymentMode || '',
    accountUsed:    accountUsedOf(src),       // incl. an account picked in the short-lived "Payment Account" column
    amount:         src.amount || '',
    status:         'Pending',
    remarks:        src.remarks || '',
    _carriedFrom:   fromLabel,
    _carriedFromId: src._id || '',
  };
  // Per-target field shape — schemas differ between variable/unexpected and fixed/semifixed
  if (targetKey === 'variable' || targetKey === 'unexpected') {
    row.date        = src.date || '';
    row.description = src.description || '';
    row.month       = MONTHS[targetMonthIdx];
  } else if (targetKey === 'fixed' || targetKey === 'semifixed') {
    row.datePaid = src.date || '';
  }
  return row;
}
async function migrateFromPreviousMonth(prev) {
  const { id: prevId, name: prevName, data: prevData } = prev;
  const prevLabel = prev.label;
  const targetMonth = MONTHS[currentMonth.month];   // captured: the toast must name where rows went
  const seq = loadSeq;
  let carriedNotSaved = false;   // rows added to this month whose automatic save has not succeeded
  try {
    canonicalNextmonthIds(prevData.nextmonth || []);   // the same ids the page gives these rows
    const staged   = (prevData.nextmonth || []).filter(r => sameText(r.status, 'Staged'));
    if (staged.length === 0) return;
    // Auto-saving below writes this month without asking — only if nobody else saved it since
    // it was loaded. Otherwise the carried rows are left unsaved and the normal Save (which
    // asks before overwriting) takes over. Checked BEFORE any row is added, so a failed check
    // leaves this month untouched.
    let monthMoved = false;
    if (!hasChanges) {
      const remote = await driveGetFileMeta(currentFileId, getFileName());
      if (isStale(seq)) return;
      monthMoved = !(currentFileRev || currentFileModified) || fileChangedSince(remote, currentFileRev, currentFileModified);
    }

    let migrated = 0;
    // The month remembers which staged rows it already received (saved with the month as
    // _carriedSourceIds), so a carried row you delete stays deleted even if the previous month
    // could not be marked Migrated (CERT-DRIVE-3).
    const received = new Set(Array.isArray(monthExtras._carriedSourceIds) ? monthExtras._carriedSourceIds.map(String) : []);
    let alreadyReceived = 0;
    const carriedSrc = [];
    staged.forEach(src => {
      // matched like status is: case and stray spaces don't matter (DEFECT-06)
      const targetKey = nextmonthTargetKey(src);
      if (!data[targetKey]) data[targetKey] = [];
      src.status = 'Migrated';
      // ids are canonical (canonicalNextmonthIds): unique, stable, the same as on the page

      // Already carried over by an earlier run that failed before updating the previous file
      if (data[targetKey].some(r => r._carriedFromId === src._id)) return;
      if (received.has(src._id)) { alreadyReceived++; return; }   // carried before, then deleted here
      received.add(src._id);
      monthExtras._carriedSourceIds = [...received];

      const row = carriedRowFrom(src, targetKey, prevLabel, currentMonth.month);
      data[targetKey].push(row);
      carriedSrc.push(src);
      migrated++;
    });
    const oddNote = unknownTargetNote(carriedSrc);

    // The user already has unsaved edits: auto-saving would upload them without being
    // asked (and could resurrect edits they're about to discard). Show the carried rows as
    // unsaved instead; the previous month stays Staged until this month is saved, and the
    // _carriedFromId check above prevents duplicates on the next load.
    // The source is marked Migrated right after the user's next successful save of this
    // month — so a carried row they delete before saving stays deleted (it isn't re-carried).
    // a row set back to Staged after it was carried (and deleted here) is not carried twice —
    // say so instead of skipping it silently (audit A-2)
    const one = alreadyReceived === 1;
    const receivedNote = alreadyReceived
      ? ` ${alreadyReceived} staged ${one ? 'entry was' : 'entries were'} already carried into this month earlier and not added again — add ${one ? 'it' : 'them'} here directly if needed.` : '';
    if (receivedNote && migrated === 0) showToast(receivedNote.trim(), 'info', 8000);
    if (hasChanges || monthMoved) {
      pendingCarrySource = { seq, id: prevId, name: prevName, data: prevData, rev: prev.rev, modified: prev.modified };
      if (migrated > 0) {
        markDirty(); switchTab(currentTab);
        showToast(`Carried ${migrated} ${migrated===1?'entry':'entries'} from ${prevLabel} — tap Save to keep.` + receivedNote + oddNote, 'info', receivedNote || oddNote ? 10000 : 3500);
      }
      return;
    }
    // Persist the carried rows in this month before marking the sources Migrated
    let sourceMarked = true;
    carrySourceSaving++;
    try {
      carriedNotSaved = migrated > 0;
      if (migrated > 0) await uploadCurrentMonth();
      carriedNotSaved = false;
      try { sourceMarked = await uploadCarrySource({ id: prevId, name: prevName, data: prevData, rev: prev.rev, modified: prev.modified }); }
      catch (e) { sourceMarked = false; console.error('Carry-over source update failed:', e); }
      // not marked yet: try again after your next successful save of this month (never blind)
      if (!sourceMarked) pendingCarrySource = { seq, id: prevId, name: prevName, data: prevData, rev: prev.rev, modified: prev.modified };
    } finally { carrySourceSaving--; }

    if (migrated > 0) {
      switchTab(currentTab); // re-render so migrated rows show immediately
      showToast(`Migrated ${migrated} ${migrated===1?'entry':'entries'} from ${prevLabel.split(' ')[0]} → ${targetMonth} and saved` +
        (sourceMarked ? '' : ` — ${prevLabel.split(' ')[0]} was changed elsewhere, so it was not updated (nothing was overwritten)`) + receivedNote + oddNote, sourceMarked && !oddNote ? 'success' : 'info', receivedNote || oddNote ? 10000 : 3500);
    }
  } catch (e) {
    console.error('Migration error:', e);
    if (!isStale(seq)) {
      // the carried rows are on screen but their automatic save failed: show them as unsaved,
      // and mark the previous month only after your own successful save
      if (carriedNotSaved) { pendingCarrySource = { seq, id: prevId, name: prevName, data: prevData, rev: prev.rev, modified: prev.modified }; markDirty(); switchTab(currentTab); }
      showToast('Migration check failed: ' + e.message + (carriedNotSaved ? ' — the carried entries are shown as unsaved; tap Save to keep them' : ''), 'error');
    }
  }
}

// Always reads master.json from Drive — no hardcoded data anywhere.
// Returns true if the month file was created and loaded.
async function createFromMaster(name, seq = loadSeq) {
  showToast('Loading master.json from Drive...','info');
  try {
    // Use MASTER_FILE_ID directly — driveDownloadText handles all fallbacks
    if (!MASTER_FILE_ID) throw new Error('No Master File ID set. Open Settings and paste your master.json file ID.');
    showToast('Downloading master.json (ID: ' + MASTER_FILE_ID.slice(0,8) + '...)','info');
    const masterText = await driveDownloadText(MASTER_FILE_ID, 'master.json');
    const masterData = JSON.parse(masterText);
    const problem = masterShapeError(masterData);
    if (problem) throw new Error('master.json is not usable: ' + problem);
    if (isStale(seq)) return false;   // month changed while downloading — don't create the old month's file

    const newData = JSON.parse(JSON.stringify(masterData));
    newData._month   = MONTHS[currentMonth.month];
    newData._year    = currentMonth.year;
    newData._created = new Date().toISOString();

    showToast('Creating ' + name + ' in Drive...','info');
    const creating = driveCreateJson(name, newData, DEST_FOLDER_ID);
    creatingFiles.set(name, creating);
    let result;
    try { result = await creating; } finally { creatingFiles.delete(name); }
    if (isStale(seq)) return false;
    buildSchemasFromData(masterData);
    currentFileId       = result.id;
    currentFileModified = result.modifiedTime || null;
    currentFileRev = revOf(result);

    loadDataFromObject(newData);
    setFileStatus(true);
    switchTab(currentTab);
    showToast(name + ' created from master!','success');
    return true;
  } catch(e) {
    if (!isStale(seq)) showToast(e.message, 'error');
    console.error('createFromMaster error:', e);
    return false;
  }
}

// Returns true on success. On failure the file is unlinked so a later Save
// can't overwrite the Drive copy with empty data.
async function loadJsonData(fileId = currentFileId, seq = loadSeq) {
  try {
    const label = `This month's file (${getFileName()})`;
    // Version first, content second: a save from another device landing in between leaves us
    // with an OLDER version than the content, so our next Save asks — never the reverse.
    const meta = await driveGetFileMeta(fileId, label);
    const text = await driveDownloadText(fileId, label);
    const obj  = JSON.parse(text);
    const problem = masterShapeError(obj);
    if (problem) throw new Error('month file is not usable: ' + problem);
    if (isStale(seq)) return false;   // month switched while loading — this result belongs elsewhere
    currentFileId       = fileId;
    currentFileModified = meta.modifiedTime || null;
    currentFileRev      = revOf(meta);
    pendingCarrySource  = null;
    hasChanges = false; document.getElementById('syncBar').classList.remove('visible');
    // Rebuild schemas from the loaded file's actual keys
    buildSchemasFromData(obj);
    loadDataFromObject(obj);
    setFileStatus(true);
    switchTab(currentTab);
    showToast('Data loaded!','success');
    return true;
  } catch(e) {
    if (isStale(seq)) return false;
    currentFileId = null; currentFileModified = null; currentFileRev = null;
    resetData(); setFileStatus(false); switchTab(currentTab);
    showToast('Load error: '+e.message,'error');
    console.error(e);
    return false;
  }
}

// Top-level keys of the month file this version doesn't use (e.g. written by a newer version).
// They are written back unchanged on Save, so an older open tab can't silently drop them.
let monthExtras = {};
const MONTH_META_KEYS = ['_version', '_month', '_year', '_saved'];
const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype'];
function extrasOf(obj) {
  return Object.fromEntries(Object.entries(obj || {}).filter(([k]) => !MONTH_META_KEYS.includes(k) && !DATA_SECTIONS.includes(k) && !UNSAFE_KEYS.includes(k)));
}
// Next Month entries the loaded version of this month already held (rows or received ids) — so a
// carried row deleted here is never brought back from Drive as "new" (files saved before
// _carriedSourceIds existed only mark carried rows by _carriedFromId)
let loadedCarriedIds = new Set();
function loadDataFromObject(obj) {
  data = monthDataFrom(obj);
  monthExtras = extrasOf(obj);
  loadedCarriedIds = receivedIdsOf(obj);
  const big = oversizedAmountRows(data);
  if (big) showToast(`${plural(big, 'row')} in this month ${big === 1 ? 'has an amount' : 'have amounts'} too large for the app (over ${fmt(MAX_AMOUNT)}) — totals may be off. Check ${big === 1 ? 'it' : 'them'}.`, 'error', 12000, true);
}
// Rows (edited outside the app) holding a money value above what the app accepts: totals of such
// amounts are not guaranteed to the paisa, so they are pointed out instead of summed silently (CERT-FIN-3)
function oversizedAmountRows(d) {
  return DATA_SECTIONS.reduce((n, k) => {
    const money = (CANONICAL_SCHEMAS[k] || []).filter(c => c.type === 'number').map(c => c.key);
    return n + (d[k] || []).filter(r => money.some(m => isMoneyText(r[m]) && Math.abs(toPaise(r[m])) > MAX_AMOUNT * 100)).length;
  }, 0);
}
// The rows of a month object, normalised the way the app holds them (no side effects)
function monthDataFrom(obj) {
  const sections = ['income','savings','fixed','semifixed','variable','unexpected','lending','nextmonth'];
  const out = {};
  // rows are edited and deleted by _id: a copied row that repeats an _id gets the same suffix a
  // carried-over duplicate gets (id_2, id_3 …), so each row can be addressed on its own (CERT-FUNC-01)
  const taken = new Set();
  const nextRows = canonicalNextmonthIds((obj.nextmonth || []).map(r => ({ ...r })));
  sections.forEach(k => (k === 'nextmonth' ? nextRows : obj[k] || []).forEach(row => { if (row && typeof row._id === 'string') taken.add(row._id); }));
  const seen = new Map();
  const uniqueId = id => {
    const n = seen.get(id) || 0;
    seen.set(id, n + 1);
    if (n === 0) return id;
    let m = n + 1;
    while (taken.has(`${id}_${m}`)) m++;
    taken.add(`${id}_${m}`);
    return `${id}_${m}`;
  };
  sections.forEach(k => {
    out[k] = (k === 'nextmonth' ? nextRows : obj[k] || []).map((row, i) => ({
      ...row,
      // _id is interpolated into inline handlers — regenerate anything that isn't a plain token
      _id: uniqueId((typeof row._id === 'string' && /^[\w-]+$/.test(row._id)) ? row._id : (k+'_'+i+'_'+Date.now())),
      ...(k === 'lending' ? { balance: String(lendBalance(row)) } : {}),
      // "Apply To" is stored as "Semi Fixed" (what every app version reads) and only SHOWN as
      // "Bills & Utilities"; a file holding the new name is read back to the stored one. Ids above
      // were taken from the row as stored, so they don't change.
      ...(k === 'nextmonth' && sameText(row.targetSection, 'Bills & Utilities') ? { targetSection: 'Semi Fixed' } : {})
    }));
  });
  return out;
}

// ── SAVE MONTH FILE ───────────────────────────────────────────────────────
function buildPayload() {
  const sections = ['income','savings','fixed','semifixed','variable','unexpected','lending','nextmonth'];
  const payload = { ...monthExtras, _version:1, _month:MONTHS[currentMonth.month], _year:currentMonth.year, _saved:new Date().toISOString() };
  sections.forEach(k => {
    // Keep stored sno in step with display order (deletes leave gaps otherwise)
    payload[k] = (data[k] || []).map((r, i) => (r.sno !== undefined ? { ...r, sno: i + 1 } : r));
  });
  return payload;
}

// Uploads this month. The file id, name and contents are captured up front so a
// month switch during the request can't send one month's rows under another's name.
async function uploadCurrentMonth() {
  const seq = loadSeq, fileId = currentFileId, name = getFileName();
  const editsAtStart = changeSeq;
  // Only a carry-over that is already in `data` when the payload is built can be completed
  // by this upload — rows carried in while it's in flight aren't in the payload (BUG-031)
  const carry = pendingCarrySource;
  if (!fileId) throw new Error('No month file loaded');
  const result = await driveUploadJson(fileId, buildPayload(), name);
  if (isStale(seq)) return;
  currentFileModified = result.modifiedTime || null;
  currentFileRev = revOf(result);
  hideRemoteBar();
  if (changeSeq === editsAtStart) {   // edits made during the upload stay "unsaved"
    hasChanges = false;
    document.getElementById('syncBar').classList.remove('visible');
  }
  // This month (with whatever carried rows the user kept) is now on Drive — mark the
  // previous month's staged rows Migrated. If this fails, the next load retries it and
  // the _carriedFromId check stops kept rows being duplicated.
  if (carry && pendingCarrySource === carry && carry.seq === seq) {
    pendingCarrySource = null;
    carrySourceSaving++;
    try { await uploadCarrySource(carry); }
    catch (e) { console.error('Carry-over source update failed:', e); }
    finally { carrySourceSaving--; }
  }
}

// Mark the previous month's carried rows Migrated — unless that file was saved from somewhere
// else since we read it (we'd overwrite that newer version). Skipping is safe: the next load
// recognises rows already carried (_carriedFromId) and doesn't add them twice.
async function uploadCarrySource(c) {
  {
    // no known version → can't prove nothing newer is there → never write blind
    const remote = (c.rev || c.modified) ? await driveGetFileMeta(c.id, c.name) : null;
    if (!remote || fileChangedSince(remote, c.rev, c.modified)) {
      showToast(`${c.name.split('_')[0].replace('-', ' ')} ${remote ? 'was changed elsewhere' : 'could not be checked'}, so its carried entries were not marked Migrated — nothing was overwritten`, 'info');
      return false;
    }
  }
  await driveUploadJson(c.id, c.data, c.name);
  return true;
}

// ── AUTOMATIC NEXT MONTH SYNC ────────────────────────────────────────────
// Saving a month that has Staged Next Month entries also puts them into the next month's file
// on Drive — the next month does not have to be opened. Drive has no transaction across two
// files and no conditional write (docs/research/V2_RESEARCH.md §1.1), so every write re-reads
// first and each entry is recognised by its stable id. Protocol
// (docs/engineering/AUTO_NEXT_MONTH_SYNC_DESIGN.md):
//  1. this month is saved first — its Staged rows are the durable record of what is owed
//  2. read the next month (version, then content), add only entries it hasn't received, and
//     write it only if its version is still the one read (otherwise read and merge again)
//  3. read it back and confirm every entry is there
//  4. only then mark those rows Migrated here (read → change → version check → write)
// A failure at any step leaves the rows Staged; a retry (the next Save, "Sync now", or opening
// the next month) adds nothing twice. Nothing is ever retried blindly after an unclear failure.
let nextSyncChain = Promise.resolve();
let saveSyncGate = Promise.resolve();   // a Save whose sync hasn't started yet (its upload is still running)
let saveSyncPending = 0;                // how many such Saves are uploading
// Resolves when no sync from this tab is running or about to start — opening a month waits for it
function nextSyncIdle() { return Promise.all([saveSyncGate, nextSyncChain]).then(() => nextSyncChain); }
let nextSyncBusy = 0;        // > 0 while a sync is writing — leaving the page asks first
let nextSyncStatus = null;   // { file, state: 'syncing'|'pending'|'conflict'|'done', text } for the open month
let syncStickyUntil = 0;     // the sticky toast on screen is our own "sync is pending" warning (until then)
const NEXT_SYNC_TRIES = 3;   // re-reads when the file changes between our read and our write

function monthAfter(m) { return m.month === 11 ? { month: 0, year: m.year + 1 } : { month: m.month + 1, year: m.year }; }
function monthLabel(m) { return `${MONTHS[m.month]} ${m.year}`; }
function monthFileNameOf(m) { return `${MONTHS[m.month]}-${m.year}_Salary_Tracker.json`; }
function monthFileQuery(name) {
  let q = `name='${qStr(name)}' and trashed=false and mimeType='application/json'`;
  if (DEST_FOLDER_ID) q += ` and '${qStr(DEST_FOLDER_ID)}' in parents`;
  return q;
}
// Ids of Next Month entries a month already received: listed in _carriedSourceIds, or present as a
// carried row (_carriedFromId) — a received entry the user deleted there stays received
function receivedIdsOf(obj) {
  const ids = new Set(Array.isArray(obj._carriedSourceIds) ? obj._carriedSourceIds.map(String) : []);
  DATA_SECTIONS.forEach(k => (Array.isArray(obj[k]) ? obj[k] : []).forEach(r => { if (r && r._carriedFromId) ids.add(String(r._carriedFromId)); }));
  return ids;
}
// The Staged rows of a month object, with the same canonical ids the page gives them
function stagedRowsOf(obj) {
  return canonicalNextmonthIds(Array.isArray(obj.nextmonth) ? obj.nextmonth : []).filter(r => r && sameText(r.status, 'Staged'));
}
// Adds to `target` each staged row it hasn't received yet (existing rows are never changed or
// removed). Pure apart from mutating `target`; returns the ids added and the ids already there.
function mergeStagedInto(target, staged, fromLabel, targetMonthIdx) {
  const have = receivedIdsOf(target);
  const received = new Set(Array.isArray(target._carriedSourceIds) ? target._carriedSourceIds.map(String) : []);
  const added = [], already = [];
  staged.forEach(src => {
    const id = String(src._id);
    if (have.has(id)) { already.push(id); return; }
    const key = nextmonthTargetKey(src);
    if (!Array.isArray(target[key])) target[key] = [];
    target[key].push(carriedRowFrom(src, key, fromLabel, targetMonthIdx));
    have.add(id); received.add(id); added.push(id);
  });
  if (added.length) target._carriedSourceIds = [...received];
  return { added, already };
}
// A month file read the safe way: version first, then content (a save landing in between
// makes our later version check fail — never the reverse)
async function readMonthFile(id, name) {
  const meta = await driveGetFileMeta(id, name);
  const obj = JSON.parse(await driveDownloadText(id, name));
  const problem = masterShapeError(obj);
  if (problem) throw new Error(name + ' is not usable: ' + problem);
  return { meta, rev: revOf(meta), modified: meta.modifiedTime || null, obj };
}
// Write `obj` over the file only if its content is still the version `read` saw. Returns the new
// version, or null when the file moved on (or its version can't be told) — never a blind write.
async function writeIfUnchanged(id, name, read, obj, src) {
  if (src) syncSessionCheck(src);
  if (!(read.rev || read.modified)) return null;
  const now = await driveGetFileMeta(id, name);
  if (fileChangedSince(now, read.rev, read.modified)) return null;
  return driveUploadJson(id, obj, name);
}
// Every write of a sync is made by the account that started it — signing out (or into another
// account) mid-sync stops it before anything else is written
function syncSessionCheck(src) {
  if (!signedIn || !accessToken || (src.who && signedInEmail && signedInEmail !== src.who))
    throw new Error('you signed out or changed Google account during the sync');
}
// The next month has no file: create it from master.json WITH the entries in it (one request).
// Returns the new file, or null when creating failed or is unclear — the caller lists again
// rather than creating twice.
async function createMonthWithEntries(target, name, staged, fromLabel, src) {
  if (creatingFiles.has(name)) { await creatingFiles.get(name).catch(() => {}); return null; }   // this tab is creating it already
  if (!MASTER_FILE_ID) throw new Error('no master.json is set in Settings, so the next month could not be created');
  const master = JSON.parse(await driveDownloadText(MASTER_FILE_ID, 'master.json'));
  const problem = masterShapeError(master);
  if (problem) throw new Error('master.json is not usable: ' + problem);
  const obj = JSON.parse(JSON.stringify(master));
  obj._month = MONTHS[target.month]; obj._year = target.year; obj._created = new Date().toISOString();
  delete obj._carriedSourceIds;                       // a template has received nothing (e.g. a master copied from a month file)
  mergeStagedInto(obj, staged, fromLabel, target.month);
  if (src) syncSessionCheck(src);
  const creating = driveCreateJson(name, obj, DEST_FOLDER_ID);
  creatingFiles.set(name, creating);
  try { return await creating; }
  catch (e) { console.error('Creating the next month failed:', e); return null; }
  finally { creatingFiles.delete(name); }
}
// Step 4: mark the confirmed rows Migrated in the source file (re-reading if it changed)
// Rows changed (e.g. on another device) after their values were synced are still marked — they ARE
// in the next month — but listed in `changed`, so the user is told the next month has the old values.
async function markSourceMigrated(src, first, ids, synced) {
  let read = first;
  for (let attempt = 0; attempt < NEXT_SYNC_TRIES; attempt++) {
    if (attempt) read = await readMonthFile(src.fileId, src.name);
    const rows = canonicalNextmonthIds(Array.isArray(read.obj.nextmonth) ? read.obj.nextmonth : []);
    let n = 0; const changed = [];
    rows.forEach(r => {
      if (!r || !ids.has(String(r._id)) || !sameText(r.status, 'Staged')) return;
      if (synced && synced.has(String(r._id)) && synced.get(String(r._id)) !== syncedContent(r)) changed.push(r.source || 'an entry');
      r.status = 'Migrated'; n++;
    });
    if (!n) return { base: read, meta: null, changed };
    const meta = await writeIfUnchanged(src.fileId, src.name, read, read.obj, src);
    if (meta) return { base: read, meta, changed };
  }
  return null;
}
// One sync of `src` (a saved month) into the month after it. Returns { state, ... }; throws on errors.
async function syncNextMonthOnce(src) {
  const target = monthAfter(src.month), tName = monthFileNameOf(target);
  const fromLabel = monthLabel(src.month);
  const sRead = await readMonthFile(src.fileId, src.name);
  const staged = stagedRowsOf(sRead.obj);
  if (!staged.length) return { state: 'none' };
  let tId = null, created = false, added = [];
  let files = newestFirst(await driveList(monthFileQuery(tName)));
  if (!files.length) {
    const made = await createMonthWithEntries(target, tName, staged, fromLabel, src);
    if (made) {
      tId = made.id; created = true; added = staged.map(r => String(r._id));
      // another device may have created the same month at the same moment
      const again = await driveList(monthFileQuery(tName)).catch(() => []);
      if (again.length > 1) warnDuplicateFiles(tName, again.length, `Your Next Month entries are in the copy just created`);
    }
    else {
      // unclear result: look again (a new file can take a moment to be listed) — never create blindly
      for (let i = 0; i < 3 && !files.length; i++) {
        if (i) await new Promise(res => setTimeout(res, 1500 * i));
        files = newestFirst(await driveList(monthFileQuery(tName)));
      }
      if (!files.length) return { state: 'pending', why: `${monthLabel(target)} could not be created` };
    }
  }
  if (!tId) {
    if (files.length > 1) warnDuplicateFiles(tName, files.length, 'Next Month entries go to the most recently changed one');
    tId = files[0].id;
    let written = false;
    for (let attempt = 0; attempt < NEXT_SYNC_TRIES && !written; attempt++) {
      const tRead = await readMonthFile(tId, tName);
      const merged = mergeStagedInto(tRead.obj, staged, fromLabel, target.month);
      if (!merged.added.length) { written = true; break; }        // everything is there already
      tRead.obj._saved = new Date().toISOString();
      if (await writeIfUnchanged(tId, tName, tRead, tRead.obj, src)) { written = true; added = merged.added; }
    }
    if (!written) return { state: 'conflict' };
  }
  // Step 3: confirm on Drive before touching the source
  const have = receivedIdsOf((await readMonthFile(tId, tName)).obj);
  const confirmed = new Set(staged.map(r => String(r._id)).filter(id => have.has(id)));
  if (confirmed.size !== staged.length) return { state: 'pending', why: `${monthLabel(target)} could not be confirmed` };
  const synced = new Map(staged.map(r => [String(r._id), syncedContent(r)]));
  const mark = await markSourceMigrated(src, sRead, confirmed, synced);
  // all synced rows, not only the ones added just now: after an unclear create they were added
  // by the attempt whose answer was lost, and must still be named
  const odd = unknownTargetNote(staged);
  return { state: mark ? 'done' : 'source', staged: staged.length, added: added.length, created, confirmed, mark, synced, odd };
}
// What of a staged row reaches the next month — to notice a row edited while it was being synced
function syncedContent(r) {
  // the target as a section, not its text: "Semi Fixed" on Drive and "Bills & Utilities" here are the same
  return JSON.stringify(['source', 'amount', 'date', 'category', 'paymentMode', 'description', 'remarks']
    .map(k => String(r[k] ?? '')).concat(nextmonthTargetKey(r), accountUsedOf(r)));
}
// The open tab shows the rows Migrated too — only if what we changed on Drive was exactly the
// version this tab has (otherwise its next Save asks as usual). Returns the rows edited on screen
// while they were being synced: they ARE in the next month, but with the values that were saved.
function applySourceMigrated(src, mark, ids, synced) {
  if (!mark || src.fileId !== currentFileId || src.seq !== loadSeq) return [];
  if (fileChangedSince(mark.base.meta, currentFileRev, currentFileModified)) return [];
  const edited = [];
  (data.nextmonth || []).forEach(r => {
    if (!ids.has(String(r._id)) || !sameText(r.status, 'Staged')) return;
    r.status = 'Migrated';
    if (synced && synced.has(String(r._id)) && synced.get(String(r._id)) !== syncedContent(r)) edited.push(r.source || 'an entry');
  });
  if (mark.meta) { currentFileModified = mark.meta.modifiedTime || null; currentFileRev = revOf(mark.meta); }
  return edited;
}
// Runs a sync for the open month (one at a time) and tells the user exactly what happened.
function syncSourceNow() { return { month: { ...currentMonth }, fileId: currentFileId, name: getFileName(), seq: loadSeq, who: signedInEmail }; }
function runNextMonthSync(fromSave, src = syncSourceNow()) {
  const run = nextSyncChain.then(() => syncAndReport(src, fromSave));
  nextSyncChain = run.catch(() => {});
  return run;
}
async function syncAndReport(src, fromSave) {
  const me = MONTHS[src.month.month], tLabel = monthLabel(monthAfter(src.month)), tMonth = MONTHS[monthAfter(src.month).month];
  const lead = fromSave ? `${me} saved. ` : '';
  const setStatus = (state, text) => {
    nextSyncStatus = { file: src.name, state, text };
    if (src.seq === loadSeq && ['nextmonth', 'dashboard'].includes(currentTab)) switchTab(currentTab);
  };
  // a new attempt replaces our own earlier "pending" warning, so its result shows at once
  if (syncStickyUntil && stickyUntil === syncStickyUntil) { stickyUntil = 0; syncStickyUntil = 0; }
  setStatus('syncing', `Syncing to ${tLabel}…`);
  nextSyncBusy++;
  let r;
  try { r = await syncNextMonthOnce(src); }
  catch (e) { console.error('Next Month sync failed:', e); r = { state: 'pending', why: e.message }; }
  finally { nextSyncBusy--; }
  const safe = `Your entries are safe (still Staged in ${me}) — tap Sync now in the Carry to Next Month tab to retry.`;
  if (r.state === 'none') { setStatus('done', ''); if (fromSave) showToast('Saved to Google Drive!', 'success'); return r; }
  if (r.state === 'pending') {
    setStatus('pending', `${tLabel} sync is pending: ${r.why}. ${safe}`);
    showToast(`${lead}${tLabel} sync is pending (${r.why}). ${safe}`, 'error', 12000, true);
    syncStickyUntil = stickyUntil;
    return r;
  }
  if (r.state === 'conflict') {
    setStatus('conflict', `${tLabel} kept changing on another device, so sync was paused to avoid overwriting newer data. ${safe}`);
    showToast(`${lead}${tLabel} changed on another device, so sync was paused to avoid overwriting newer data. ${safe}`, 'error', 12000, true);
    syncStickyUntil = stickyUntil;
    return r;
  }
  const edited = [...applySourceMigrated(src, r.mark, r.confirmed, r.synced), ...((r.mark && r.mark.changed) || [])];
  const n = r.staged, entries = n === 1 ? 'entry' : 'entries';
  const k = n - r.added;
  const extra = k ? ` (${k} had been received there before and ${k === 1 ? 'was' : 'were'} not added again — only if you deleted ${k === 1 ? 'it' : 'them'} there on purpose and want ${k === 1 ? 'it' : 'them'} back, add ${k === 1 ? 'it' : 'them'} there by hand)` : '';
  if (edited.length) {
    setStatus('done', '');
    showToast(`${lead}${n} Next Month ${entries} synced to ${tLabel}, but ${edited.map(x => `"${x}"`).join(', ')} ${edited.length === 1 ? 'was' : 'were'} changed (here or on another device) while being synced — ${tMonth} has the values as saved before the change. Update ${edited.length === 1 ? 'it' : 'them'} in ${tMonth} if needed.${r.odd}`, 'error', 15000, true);
    if (src.seq === loadSeq) { markDirty(); switchTab(currentTab); }
    return r;
  }
  const made = r.created ? ` (its file was created)` : '';
  if (r.state === 'source') {
    setStatus('done', '');
    showToast(`${lead}${n} Next Month ${entries} synced to ${tLabel}${made}${extra}. ${me} changed elsewhere, so they still show Staged here — the next sync marks them Migrated without adding them twice.${r.odd}`, 'info', 9000);
    return r;
  }
  setStatus('done', '');
  showToast(`${lead}${n} Next Month ${entries} synced to ${tMonth}${made}${extra}.${r.odd}`, r.odd ? 'info' : 'success', r.odd ? 12000 : 6000);
  return r;
}
// "Sync now" (Next Month tab): unsaved edits are saved first — only saved entries are synced
async function syncNextMonthNow() {
  if (!currentFileId || nextSyncBusy || document.getElementById('saveBtn')?.disabled) return;   // a Save (and its sync) is running
  if (hasChanges) return saveToGDrive();
  return runNextMonthSync(false);
}
function nextSyncBannerHtml() {
  if (!currentFileId) return '';
  const staged = (data.nextmonth || []).filter(r => sameText(r.status, 'Staged')).length;
  const st = nextSyncStatus && nextSyncStatus.file === getFileName() ? nextSyncStatus : null;
  const busy = !!(st && st.state === 'syncing') || nextSyncBusy > 0;
  if (!staged && !busy) return '';
  const tl = monthLabel(monthAfter(currentMonth));
  const text = busy ? `Syncing to ${tl}…`
    : st && (st.state === 'pending' || st.state === 'conflict') ? st.text
    : `${staged} Staged ${staged === 1 ? 'entry goes' : 'entries go'} to ${tl} automatically when you save this month.`;
  const alert = st && (st.state === 'pending' || st.state === 'conflict') && !busy;
  return `<div class="next-sync${alert ? ' is-alert' : ''}" role="status">${icon('arrowRightCircle')}<span>${escHtml(text)}</span>` +
    `<button type="button" class="btn btn-secondary btn-sm" onclick="syncNextMonthNow()"${busy ? ' disabled' : ''}>${hasChanges ? 'Save &amp; sync' : 'Sync now'}</button></div>`;
}
// Saving over a version changed elsewhere: Next Month entries that reached this month on Drive
// meanwhile (from a sync on another tab/device) are added here first, so a "replace" can't drop them.
// Returns { kept, meta } — meta is the Drive version that was merged. Changes nothing if the month
// was switched while reading (the caller checks isStale).
async function keepCarriedFromDrive(fileId, name, seq = loadSeq) {
  // version first, then content; a network failure throws (the caller saves nothing)
  const meta = await driveGetFileMeta(fileId, name);
  const text = await driveDownloadText(fileId, name);
  if (isStale(seq) || fileId !== currentFileId) return { kept: 0, meta };
  // a damaged Drive copy holds no usable entries — replacing it with this tab's copy repairs it (as before)
  let remote;
  try { remote = JSON.parse(text); } catch (_) { return { kept: 0, meta, damaged: true }; }
  if (masterShapeError(remote)) return { kept: 0, meta, damaged: true };
  const local = receivedIdsOf({ _carriedSourceIds: monthExtras._carriedSourceIds, ...data });
  loadedCarriedIds.forEach(id => local.add(id));                // deleted here since loading → stays deleted
  const taken = new Set(DATA_SECTIONS.flatMap(k => (data[k] || []).map(r => r._id)));
  let added = 0;
  DATA_SECTIONS.forEach(k => (Array.isArray(remote[k]) ? remote[k] : []).forEach(r => {
    if (!r || typeof r !== 'object' || !r._carriedFromId || local.has(String(r._carriedFromId))) return;
    let id = (typeof r._id === 'string' && /^[\w-]+$/.test(r._id) && !taken.has(r._id)) ? r._id : `${k}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    taken.add(id); local.add(String(r._carriedFromId));
    if (!data[k]) data[k] = [];
    data[k].push({ ...r, _id: id });
    added++;
  }));
  const before = Array.isArray(monthExtras._carriedSourceIds) ? monthExtras._carriedSourceIds.map(String) : [];
  const union = new Set([...before, ...(Array.isArray(remote._carriedSourceIds) ? remote._carriedSourceIds.map(String) : [])]);
  if (union.size !== before.length || added) monthExtras._carriedSourceIds = [...union];
  if (added) markDirty();
  return { kept: added, meta };
}

// ── CROSS-DEVICE CHANGES ─────────────────────────────────────────────────
// When the user comes back to this tab, check (one read, no popup) whether the open month was
// saved from another device. Nothing is reloaded or overwritten automatically.
let remoteCheckBusy = false;
async function checkRemoteChange() {
  if (remoteCheckBusy || !signedIn || !currentFileId || !(currentFileRev || currentFileModified)) return;
  if (Date.now() >= tokenExpiresAt || loadInFlight) return;   // never open a sign-in window for this
  const seq = loadSeq, fileId = currentFileId, rev = currentFileRev, mod = currentFileModified;
  remoteCheckBusy = true;
  try {
    const remote = await driveGetFileMeta(fileId, getFileName());
    // a load or our own save happened meanwhile — this answer is about an older state
    if (isStale(seq) || fileId !== currentFileId || rev !== currentFileRev || mod !== currentFileModified) return;
    if (fileChangedSince(remote, rev, mod)) showRemoteChanged();
  } catch (_) { /* a background check never interrupts the user */ }
  finally { remoteCheckBusy = false; }
}
function showRemoteChanged() {
  const bar = document.getElementById('remoteBar');
  document.getElementById('remoteText').innerHTML = hasChanges
    ? '<strong>Saved from another device.</strong> Your unsaved changes are still here — Save will ask before replacing that version.'
    : '<strong>Updated on another device.</strong> Load the latest version to see it.';
  document.getElementById('remoteLoad').hidden = hasChanges;
  bar.hidden = false;
}
function hideRemoteBar() { const b = document.getElementById('remoteBar'); if (b) b.hidden = true; }
function loadLatest() {
  if (hasChanges) return;            // never drop unsaved edits from here
  hideRemoteBar();
  loadSeq++;
  currentFileId = null; currentFileModified = null; currentFileRev = null;
  resetData(); setFileStatus(false); switchTab(currentTab);
  loadOrCreateCurrentMonth();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkRemoteChange(); });

async function saveToGDrive() {
  // Nothing to save without a loaded file — load it instead of uploading blind
  if (!currentFileId) { await loadOrCreateCurrentMonth(); return; }
  const btn = document.getElementById('saveBtn');
  const seq = loadSeq;
  btn.innerHTML = '<div class="spinner"></div>';
  btn.disabled = true;
  try {
    // A "Sync now" still writing this month must finish first — its own write isn't "changed elsewhere"
    await nextSyncChain;
    if (isStale(seq)) { showToast('Month changed — nothing was saved','error'); return; }
    // Saving replaces the whole file — warn if it changed elsewhere (e.g. another device) since we loaded it
    if (currentFileRev || currentFileModified) {
      let base = { rev: currentFileRev, modified: currentFileModified };
      let remote = await driveGetFileMeta(currentFileId, getFileName());
      // Repeats if the Drive version changes again while the question is open (e.g. a Next Month
      // sync from another tab lands meanwhile): that version is read and asked about too
      for (let round = 0; fileChangedSince(remote, base.rev, base.modified); round++) {
        // Next Month entries synced into this month on Drive are added here first, so even
        // "replace" keeps them. If that version can't be read, nothing is saved (never blind).
        let merged;
        try { merged = await keepCarriedFromDrive(currentFileId, getFileName(), seq); }
        catch (e) {
          console.error('Reading the Drive version failed:', e);
          if (!isStale(seq)) showToast(`This month changed on Drive and its new version couldn't be read (${e.message}), so nothing was saved — Next Month entries synced into it must not be lost. Try Save again.`, 'error', 12000, true);
          return;
        }
        if (isStale(seq)) { showToast('Month changed — nothing was saved','error'); return; }
        const kept = merged.kept;
        if (merged.damaged) showToast('The Drive copy of this month is damaged (not valid month data). Saving replaces it with what you see here; an older copy stays under File → Manage versions in Drive.', 'info', 10000);
        if (kept) showToast(`${kept} Next Month ${kept === 1 ? 'entry' : 'entries'} synced into this month from another device ${kept === 1 ? 'was' : 'were'} added here, so ${kept === 1 ? 'it is' : 'they are'} not lost.`, 'info', 9000);
        const ok = await showConfirmModal(
          'File changed on Drive',
          (round ? 'It changed on Drive <strong>again</strong> while you were deciding. ' : '') +
          'This month\'s file was saved from somewhere else (another device or tab) after you opened it. ' +
          'Saving now will <strong>replace that version</strong> with what you see here.' +
          `<span class="muted-note">Not sure? Choose No, keep a copy of the Drive version with the button below, then compare.</span>` +
          `<button type="button" class="btn btn-secondary btn-sm conflict-download" onclick="downloadDriveCopy()">${icon('download')} Download the Drive version</button>`,
          'danger'
        );
        if (!ok) return;
        if (isStale(seq)) { showToast('Month changed — nothing was saved','error'); return; }
        base = { rev: revOf(merged.meta), modified: merged.meta.modifiedTime || null };   // the version just merged and agreed to
        remote = await driveGetFileMeta(currentFileId, getFileName());
      }
    }
    if (isStale(seq)) { showToast('Month changed — nothing was saved','error'); return; }
    const staged = (data.nextmonth || []).some(r => sameText(r.status, 'Staged'));
    const src = syncSourceNow();                     // captured before the upload: a month switch can't change it
    // from now until its sync has started, a month being opened waits (it may be the one synced)
    let openGate = () => {};
    if (staged) {
      const gate = new Promise(res => { openGate = () => { saveSyncPending--; res(); }; });
      saveSyncPending++; saveSyncGate = saveSyncGate.then(() => gate);
    }
    let syncing;
    try {
      await uploadCurrentMonth();
      // Staged Next Month entries go to next month's file now (it doesn't have to be opened) —
      // also when another month was opened during the upload (the sync uses the captured files)
      if (staged) syncing = runNextMonthSync(true, src);
    } finally { openGate(); }
    if (syncing) await syncing;
    else showToast('Saved to Google Drive!','success');
  } catch(e) {
    showToast('Save error: '+e.message,'error');
    console.error(e);
  } finally {
    btn.innerHTML = icon('cloudUpload') + ' Save';
    btn.disabled = false;
  }
}

// ── MASTER JSON EDITOR ────────────────────────────────────────────────────
// Downloads master.json from the ID in Settings and returns { id, text }.
// It never switches to another file on its own: a 404 can mean "not readable by this account"
// rather than missing, and another file called master.json may be an unrelated copy — writing
// a deletion into it would change the wrong file. Only the editor may OFFER a same-named
// file, and the Settings ID changes only if the user says yes.
async function downloadMaster() {
  if (!MASTER_FILE_ID) throw new Error('No master.json File ID is set. Open Settings and paste it from your Drive share link.');
  return { id: MASTER_FILE_ID, text: await driveDownloadText(MASTER_FILE_ID, 'master.json') };
}
// For the editor: content plus its Drive version, read inside the master queue so no sync
// from this app can land between the two reads
function readMasterForEditor(id) {
  return queueMasterChange(async () => {
    // version first, then content (a change landing in between makes Save refuse — the safe direction)
    const meta = await driveGetFileMeta(id, 'master.json');
    const text = await driveDownloadText(id, 'master.json');
    return { id, text, rev: revOf(meta), modified: meta.modifiedTime || null };
  });
}
// The configured master.json can't be opened (404): offer a same-named file, if the user wants it
async function offerOtherMaster(original) {
  // only files this account owns — never a master.json someone else shared (SEC-V2-04)
  const files = await driveList(`name='master.json' and 'me' in owners and trashed=false and mimeType='application/json'`);
  if (files.length === 0) throw original;
  const other = files[0].id;
  const who = signedInEmail ? ` (<strong>${escHtml(signedInEmail)}</strong>)` : '';
  const ok = await showConfirmModal('Use a different master.json?',
    `The master.json File ID in Settings (<code>${escHtml(MASTER_FILE_ID.slice(0, 10))}…</code>) can't be opened by the signed-in Google account${who}. ` +
    `${files.length > 1 ? `${files.length} files named master.json were found in this account; the first is` : 'This account has a file named master.json:'} <code>${escHtml(other)}</code>.` +
    `<span class="muted-note">Use it from now on? Settings will be updated. Choose No if you're signed in with the wrong account.</span>`);
  if (!ok) throw original;
  return other;
}

// master.json changes (delete/add sync) run one at a time, each on a fresh download, so a
// second change can't upload a copy that predates the first one and undo it (lost update).
let masterQueue = Promise.resolve();
function queueMasterChange(fn) {
  const run = masterQueue.then(fn, fn);
  masterQueue = run.catch(() => {});
  return run;
}

// The file the editor was loaded from and its Drive version. Save writes to exactly that file,
// and only if nobody changed it meanwhile (e.g. a row-delete sync) — otherwise it would undo that change.
let masterEditor = null;
async function editMasterJson() {
  if (!accessToken) { showToast('Please sign in first','error'); return; }
  closeModal('settingsModal');
  showToast('Loading master.json...','info');
  try {
    if (!MASTER_FILE_ID) throw new Error('No master.json File ID is set. Open Settings and paste it from your Drive share link.');
    let got;
    try { got = await readMasterForEditor(MASTER_FILE_ID); }
    catch (e) {
      if (e.status !== 404) throw e;
      got = await readMasterForEditor(await offerOtherMaster(e));
      MASTER_FILE_ID = got.id;
      localStorage.setItem('st_master_id', got.id);
      showToast('master.json File ID updated in Settings','success');
    }
    const { text } = got;
    masterEditor = { id: got.id, rev: got.rev, modified: got.modified };
    document.getElementById('masterJsonEditor').value = JSON.stringify(JSON.parse(text), null, 2);
    showToast('master.json loaded','success');
    openModal('masterJsonModal');
  } catch(e) {
    console.error('editMasterJson error:', e);
    showToast(e.message,'error');
  }
}

const DATA_SECTIONS = ['income','savings','fixed','semifixed','variable','unexpected','lending','nextmonth'];
// '' when obj is a usable tracker file, otherwise what's wrong. Sections are optional,
// but when present must be lists of row objects — anything else crashes rendering.
function masterShapeError(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return 'top level must be a JSON object';
  for (const k of DATA_SECTIONS) {
    if (obj[k] == null) continue;   // missing or null section = empty (as before)
    if (!Array.isArray(obj[k])) return `"${k}" must be a list [ ... ]`;
    const bad = obj[k].findIndex(r => !r || typeof r !== 'object' || Array.isArray(r));
    if (bad >= 0) return `"${k}" row ${bad + 1} must be an object { ... }`;
  }
  return '';
}
function parseMasterEditor() {
  let json;
  try { json = JSON.parse(document.getElementById('masterJsonEditor').value); }
  catch(e) { showToast('Invalid JSON: '+e.message,'error'); return null; }
  const problem = masterShapeError(json);
  if (problem) { showToast('Invalid master.json: '+problem,'error'); return null; }
  return json;
}
function formatMasterJson() {
  const json = parseMasterEditor();
  if (!json) return;
  document.getElementById('masterJsonEditor').value = JSON.stringify(json, null, 2);
  showToast('Formatted','success');
}
function validateMasterJson() {
  const json = parseMasterEditor();
  if (!json) return;
  const present = DATA_SECTIONS.filter(k => Array.isArray(json[k]));
  const rows = present.reduce((n, k) => n + json[k].length, 0);
  showToast(`Valid JSON — ${plural(present.length, 'section')}, ${plural(rows, 'row')}`,'success');
}

let masterSaveBusy = false;   // a double-click must not upload master.json twice (CERT-FUNC-04)
async function saveMasterJson() {
  if (masterSaveBusy) return;
  const json = parseMasterEditor();
  if (!json) return;
  masterSaveBusy = true;
  try {
    showToast('Saving...','info');
    const ed = masterEditor;
    if (!ed) throw new Error('Open Edit Master JSON again before saving.');
    await queueMasterChange(async () => {
      const remote = await driveGetFileMeta(ed.id, 'master.json');
      if (!(ed.rev || ed.modified) || fileChangedSince(remote, ed.rev, ed.modified)) throw new Error(
        'master.json changed after you opened the editor (for example a row deletion was synced to it). ' +
        'Nothing was saved, so that change is kept. Your edits are still in the editor — copy what you need, then close and reopen Edit Master JSON.');
      const res = await driveUploadJson(ed.id, json, 'master.json');
      ed.rev = revOf(res); ed.modified = res.modifiedTime || null;
    });
    // Rebuild schemas from updated master
    buildSchemasFromData(json);
    showToast('master.json saved!','success');
    closeModal('masterJsonModal');
  } catch(e) {
    showToast(e.message,'error');
    console.error(e);
  } finally { masterSaveBusy = false; }
}

// ── EXPORT TO EXCEL ───────────────────────────────────────────────────────
// Backup copy of the open month on this device: exactly what Save would write to Drive
// Keep a local copy of what is on Drive right now (used from the "File changed on Drive" question)
async function downloadDriveCopy() {
  if (!currentFileId) return;
  try {
    const text = await driveDownloadText(currentFileId, getFileName());
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    saveBlob(new Blob([text], { type: 'application/json' }), getFileName().replace('.json', `_Drive-copy_${stamp}.json`));
  } catch (e) { showToast('Could not download the Drive version: ' + e.message, 'error'); }
}
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);   // iOS may start the download late
  showToast(`Downloaded ${name}`, 'success');
}
function downloadMonthJson() {
  if (!currentFileId) { showToast('Open a month first — there is nothing to back up yet','error'); return; }
  saveBlob(new Blob([JSON.stringify(buildPayload(), null, 2)], { type: 'application/json' }), getFileName());
}
// ── RESTORE FROM A BACKUP FILE ───────────────────────────────────────────
// Read → validate → preview what changes → explicit confirm → the backup becomes UNSAVED
// changes of the open month. Nothing is written to Drive until the user presses Save, and
// Discard brings back the Drive version — the existing data is untouched until then.
const RESTORE_MAX_BYTES = 2 * 1024 * 1024;
let restoreCandidate = null;
function startRestore() {
  if (!currentFileId) { showToast('Open a month first — the backup is restored into the open month','error'); return; }
  const input = document.getElementById('restoreFile');
  input.value = '';
  input.click();
}
async function onRestoreFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    if (file.size > RESTORE_MAX_BYTES) throw new Error('That file is larger than 2 MB — it is not a Salary Tracker month backup.');
    let obj;
    try { obj = JSON.parse(await file.text()); } catch (_) { throw new Error('That file is not valid JSON.'); }
    const problem = masterShapeError(obj) || backupValuesError(obj);
    if (problem) throw new Error('That file is not a usable month backup: ' + problem);
    if (!DATA_SECTIONS.some(k => Array.isArray(obj[k]))) throw new Error('That file has no Salary Tracker sections (income, savings, expenses …).');
    restoreCandidate = { obj, fileName: file.name, seq: loadSeq, fileId: currentFileId };
    closeModal('settingsModal');
    document.getElementById('restoreBody').innerHTML = restorePreviewHtml(obj, file.name);
    openModal('restoreModal');
  } catch (e) {
    restoreCandidate = null;
    showToast('Restore stopped: ' + e.message, 'error');
  }
}
// A backup's rows may only hold plain values, and not absurdly many (SEC-V2-05: deeply nested
// values crash rendering and Save). Files on Drive keep the older, looser check so no existing month stops loading.
const RESTORE_MAX_ROWS = 5000;
function backupValuesError(obj) {
  for (const k of DATA_SECTIONS) {
    const rows = obj[k] || [];
    if (rows.length > RESTORE_MAX_ROWS) return `"${k}" has more than ${RESTORE_MAX_ROWS} rows`;
    const i = rows.findIndex(r => Object.values(r).some(v => v !== null && typeof v === 'object'));
    if (i >= 0) return `"${k}" row ${i + 1} contains a nested value`;
  }
  return '';
}
// What the backup would change, section by section, plus the effect on the key totals
function restoreDiff(current, backup) {
  const strip = r => { const { sno, balance, ...rest } = r; return JSON.stringify(rest); };
  return DATA_SECTIONS.map(k => {
    const cur = current[k] || [], bak = backup[k] || [];
    const curById = new Map(cur.map(r => [r._id, r]));
    const bakIds = new Set(bak.map(r => r._id));
    let added = 0, changed = 0, same = 0;
    bak.forEach(r => {
      const c = curById.get(r._id);
      if (!c) added++; else if (strip(c) !== strip(r)) changed++; else same++;
    });
    const removed = cur.filter(r => !bakIds.has(r._id)).length;
    return { key: k, now: cur.length, after: bak.length, added, removed, changed, same };
  });
}
function restorePreviewHtml(obj, fileName) {
  const backup = monthDataFrom(obj);
  const diff = restoreDiff(data, backup);
  const a = computeTotals(data), b = computeTotals(backup);
  const label = { income:'Income', savings:'Savings', fixed:'Fixed', semifixed:'Bills & Utilities', variable:'Variable', unexpected:'Unexpected', lending:'Lending', nextmonth:'Carry to Next Month' };
  const month = MONTHS[currentMonth.month] + ' ' + currentMonth.year;
  const fileMonth = obj._month && obj._year ? `${obj._month} ${obj._year}` : '';
  const warnings = [];
  if (fileMonth && fileMonth !== month) warnings.push(`This backup is from <strong>${escHtml(fileMonth)}</strong>, but the open month is <strong>${escHtml(month)}</strong>.`);
  if (!fileMonth) warnings.push('The backup does not say which month it is from.');
  const badAmounts = DATA_SECTIONS.reduce((n, k) => n + (backup[k] || []).filter(r => String(r.amount ?? '').trim() !== '' && !isMoneyText(r.amount)).length, 0);
  const bigAmounts = oversizedAmountRows(backup);
  if (bigAmounts) warnings.push(`${plural(bigAmounts, 'row')} ${bigAmounts === 1 ? 'has an amount' : 'have amounts'} too large for the app (over ${fmt(MAX_AMOUNT)}) — totals may be off; check ${bigAmounts === 1 ? 'it' : 'them'} after restoring.`);
  if (badAmounts) warnings.push(`${plural(badAmounts, 'row')} ${badAmounts === 1 ? 'has an amount' : 'have amounts'} that can't be read as money — check them after restoring.`);
  if (hasChanges) warnings.push('Your current <strong>unsaved changes</strong> will be replaced by the backup.');
  const rows = diff.filter(d => d.now || d.after).map(d => `<tr>
      <td>${label[d.key]}</td><td class="num">${d.now}</td><td class="num">${d.after}</td>
      <td class="restore-delta">${[d.added && `<span class="is-paid">+${d.added} new</span>`, d.removed && `<span class="is-alert">−${d.removed} removed</span>`, d.changed && `<span class="is-pending">${d.changed} changed</span>`].filter(Boolean).join(' · ') || '<span class="muted">no change</span>'}</td></tr>`).join('');
  const tot = (name, x, y) => `<tr><td>${name}</td><td class="num">${fmt(x)}</td><td class="num">${fmt(y)}</td><td class="restore-delta">${x === y ? '<span class="muted">same</span>' : fmt(addMoney(y, -x))}</td></tr>`;
  return `
    <p class="modal-lead">From <strong>${escHtml(fileName)}</strong> into <strong>${escHtml(month)}</strong>. Nothing is written to Google Drive until you press <strong>Save</strong>; <strong>Discard</strong> brings back the Drive version.</p>
    ${warnings.map(w => `<div class="restore-warning">${icon('alertCircle')}<span>${w}</span></div>`).join('')}
    <div class="breakdown-table-wrap"><table class="bd-table restore-table">
      <thead><tr><th>Section</th><th class="num">Now</th><th class="num">Backup</th><th>Change</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4">Both are empty</td></tr>'}</tbody>
    </table></div>
    <div class="breakdown-table-wrap"><table class="bd-table restore-table">
      <thead><tr><th>Total</th><th class="num">Now</th><th class="num">Backup</th><th>Difference</th></tr></thead>
      <tbody>${tot('Income received', a.incomePaid, b.incomePaid)}${tot('Expenses paid', a.expPaid, b.expPaid)}${tot('Net savings', a.netSaved, b.netSaved)}${tot('Net balance', a.net, b.net)}</tbody>
    </table></div>`;
}
function applyRestore() {
  const c = restoreCandidate;
  restoreCandidate = null;
  closeModal('restoreModal');
  // The month (or file) changed while the preview was open — this backup was checked against other data
  if (!c || c.seq !== loadSeq || c.fileId !== currentFileId) { showToast('The open month changed — nothing was restored','error'); return; }
  buildSchemasFromData(c.obj);
  loadDataFromObject(c.obj);
  pendingCarrySource = null;   // carried rows not in the backup must not get their source marked Migrated
  markDirty();
  switchTab(currentTab);
  showToast(`Restored ${c.fileName} — review it, then Save to keep it or Discard to undo`, 'success');
}
function cancelRestore() { restoreCandidate = null; closeModal('restoreModal'); }

function exportExcel() {
  try {
    const wb = XLSX.utils.book_new();
    const sections = ['income','savings','fixed','semifixed','variable','unexpected','lending','nextmonth'];
    const sheetNames = {income:'Income',savings:'Savings',fixed:'Fixed Expenses',semifixed:'Bills & Utilities',
                        variable:'Variable Exp',unexpected:'Unexpected Exp',lending:'Lending & Borrowing',
                        nextmonth:'Carry to Next Month'};
    // Cells stay real numbers (SUM works); they just display as ₹ with two decimals
    const INR = '"₹"#,##0.00;-"₹"#,##0.00';
    const asMoney = (ws, skipCol = -1) => {
      Object.keys(ws).forEach(ref => {
        if (ref[0] === '!' || ws[ref].t !== 'n') return;
        if (XLSX.utils.decode_cell(ref).c !== skipCol) ws[ref].z = INR;
      });
      return ws;
    };
    // Same numbers as the in-app dashboard
    const t = computeTotals();
    XLSX.utils.book_append_sheet(wb, asMoney(XLSX.utils.aoa_to_sheet([
      ['Salary Tracker — '+MONTHS[currentMonth.month]+' '+currentMonth.year],[''],
      ['Income Received (Paid)', t.incomePaid, '', 'Pending Income', t.incomePending, '', 'Delayed Income', t.incomeDelayed],[''],
      ['Total Expenses (Paid)', t.expPaid, '', 'Savings (Saved)', t.saved, '', 'Net Balance', t.net],
      ['Withdrawn from Savings', t.withdrawn, '', 'Net Savings', t.netSaved, '', 'Projected Month-End', t.projected, '', 'Savings Rate (of Income Received)', pctText(t.q.savingsRate)],[''],
      ['Category', 'Paid', 'Pending', 'Delayed'],
      ['Fixed Expenses',      t.cat.fixed.paid,      t.cat.fixed.pending,      t.cat.fixed.delayed],
      ['Bills & Utilities', t.cat.semifixed.paid,  t.cat.semifixed.pending,  t.cat.semifixed.delayed],
      ['Variable Expenses',   t.cat.variable.paid,   t.cat.variable.pending,   t.cat.variable.delayed],
      ['Unexpected Expenses', t.cat.unexpected.paid, t.cat.unexpected.pending, t.cat.unexpected.delayed],
      ['Total Expenses',      t.expPaid,             t.expPending,             t.expDelayed],
      [t.withdrawn > 0 ? 'Savings (Saved − Withdrawn)' : 'Savings', t.netSaved, t.savingsPending, ''],[''],
      ['Lending', 'Total Lent', t.lent, 'Total Borrowed', t.borrowed, 'To Receive', t.toReceive, 'To Pay', t.toPay],
      ...(t.loanCount ? [[''], ['Loans', 'EMIs This Month', t.emi, 'Principal Remaining', t.loanRemaining,
                               'EMI % of Expected Income', t.emiPct === null ? '' : pctText(t.q.emiPct)]] : []),
      ...(t.categories.length ? [[''], ['Spending by Category (Paid)', 'Amount', 'Subcategories'],
          ...t.categories.map(c => [c.name, c.amount, c.subs.map(x => `${x.name}: ${fmt(x.amount)}`).join(', ')])] : []),
    ])), 'Dashboard');
    sections.forEach(key => {
      const schema = SCHEMAS[key] || [];
      const headers = schema.map(c => c.label);
      XLSX.utils.book_append_sheet(wb, asMoney(XLSX.utils.aoa_to_sheet([
        [sheetNames[key]+' — '+MONTHS[currentMonth.month]+' '+currentMonth.year],
        headers,
        ...(data[key]||[]).map((row,i)=>schema.map(c=>{
          if (c.type === 'sno') return i+1;
          if (c.key === 'balance') return lendBalance(row);
          if (c.type === 'number') return (row[c.key] === '' || row[c.key] == null) ? '' : round2(row[c.key]);
          if (c.key === 'targetSection') return targetLabel(row[c.key]) || '';
          return fieldValue(row, c.key) || '';
        }))
      ]), schema.findIndex(c => c.type === 'sno')), sheetNames[key]);
    });
    XLSX.writeFile(wb, MONTHS[currentMonth.month]+'-'+currentMonth.year+'_Salary_Tracker.xlsx');
    showToast('Excel downloaded!','success');
  } catch(e) { showToast('Export error: '+e.message,'error'); }
}

// ── MATH HELPERS ─────────────────────────────────────────────────────────
// Amounts are stored as strings and may be hand-edited in master.json ("1,250", "₹500", " 300 ")
// Interest rates are free text ("8.5%", "9% p.a.", "@ 9%"): the first number written is the rate (DEFECT-07)
function rateNum(v) {
  const m = /\d+(?:\.\d+)?|\.\d+/.exec(String(v ?? '').replace(/,/g, ''));
  return m ? Number(m[0]) : 0;
}
// The same rate as an exact decimal: [digits, decimals] ("8.25%" → [825n, 2])
function rateDecimal(v) {
  const m = /\d+(?:\.\d+)?|\.\d+/.exec(String(v ?? '').replace(/,/g, ''));
  if (!m) return [0n, 0];
  const [i, f = ''] = m[0].split('.');
  return [BigInt((i || '0') + f), f.length];
}
// Exact outstanding-weighted average rate, as [n, d, 1] for pctText: Σ rate × pending ÷ Σ pending
function loanRateRatio(rows) {
  const parts = rows.map(r => ({ rate: rateDecimal(r.interestRate), p: BigInt(toPaise(r.pendingAmount)) }));
  const k = Math.max(0, ...parts.map(x => x.rate[1]));
  const n = parts.reduce((s, x) => s + x.rate[0] * 10n ** BigInt(k - x.rate[1]) * x.p, 0n);
  const d = parts.reduce((s, x) => s + x.p, 0n) * 10n ** BigInt(k);
  return [n.toString(), d.toString(), 1];   // strings: totals stay plain JSON-safe data
}
function toNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? '').replace(/\u2212/g, '-').replace(/[₹,\s]/g, ''));
  return isFinite(n) ? n : 0;
}
// Strict check for what a user may type into an amount field: ₹ and spaces allowed, a
// leading minus, digits either ungrouped or grouped the Western (1,234,567) or Indian
// (12,34,567) way, and an optional decimal part ("5." and ".5" are fine).
// Rejects "12abc", "0x10", "1e3", "Infinity", "1,2,3", "1,5" — which would be mis-read.
const MONEY_RE = /^-?(\d+|\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})*,\d{3})?(\.\d*)?$/;
function isMoneyText(v) {
  const s = String(v ?? '').replace(/[₹\s]/g, '');
  return MONEY_RE.test(s) && /\d/.test(s);
}
// Largest single amount accepted from the user. Keeps every sum of a month's rows far
// inside the exact-integer range of paise (2^53 paise ≈ ₹90 trillion).
const MAX_AMOUNT = 1e12;   // ₹1,00,000 crore
// Integer paise, rounded half away from zero on the decimal digits as written — so
// "1.005" → 101 and "1.0049999" → 100 exactly, with no binary floating-point step.
// Numbers are first turned into their shortest round-trip decimal string (0.1+0.2 →
// "0.30000000000000004" → 30). Exact while the result is below 2^53 paise.
function toPaise(v) {
  // "−" (U+2212) is the minus this app displays — a hand-edited file may contain it (DEFECT-04)
  let s = typeof v === 'number' ? (isFinite(v) ? String(v) : '0') : String(v ?? '').replace(/\u2212/g, '-').replace(/[₹,\s]/g, '');
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (m[2] === '' && !m[3])) {              // exponent form or a lenient legacy read ("12abc")
    const n = toNum(v);
    return (Math.sign(n) * Math.round(Math.abs(n) * 100)) || 0;
  }
  const frac = (m[3] || '').padEnd(3, '0');
  let p = Number(m[2] || '0') * 100 + Number(frac.slice(0, 2)) + (frac.charCodeAt(2) >= 53 ? 1 : 0);   // '5' = 53
  return (m[1] ? -p : p) || 0;                       // || 0: never −0
}
// Round to paise, half away from zero (₹1.005 → 1.01, −₹1.005 → −1.01)
function round2(n)          { return toPaise(n) / 100; }
// Status / type match ignores case and stray spaces ("paid " counts as "Paid")
function sameText(a, b)     { return String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase(); }
// Each amount is rounded to paise, then the paise are summed exactly
function sum(arr,f)         { return arr.reduce((s,r)=>s+toPaise(r[f]),0) / 100; }
// Exact sum of already-numeric rupee values
function addMoney(...vals)  { return vals.reduce((s,v)=>s+toPaise(v),0) / 100; }
function sumIf(arr,f,cf,cv) { return sum(arr.filter(r=>sameText(r[cf],cv)), f); }
function fmt(n) {
  const v = round2(n);   // exact decimal-string rounding, same as the totals
  const s = Math.abs(v).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
  return (v < 0 ? '−₹' : '₹') + s;   // round2 first so -0.001 shows ₹0.00, not ₹-0.00
}
// Money edit fields: show "₹1,250.00" at rest, swap in the plain number while editing
function moneyText(v)  { return String(v ?? '').trim() === '' ? '' : fmt(v); }
function moneyInput(cls, raw, onchange, style = '') {
  return `<input class="${cls} money-input" type="text" inputmode="decimal" data-raw="${escAttr(raw)}" value="${escAttr(moneyText(raw))}"
    onfocus="this.value=this.dataset.raw;this.select()" onblur="this.value=moneyText(this.dataset.raw)" onchange="${onchange}"${style ? ` style="${style}"` : ''}>`;
}
// Lending balance = amount − returned (what is still owed on the entry)
function lendBalance(r)     { return (toPaise(r.amount) - toPaise(r.returned)) / 100; }

// ── TABS ─────────────────────────────────────────────────────────────────
// The tab strip scrolls sideways on phones: keep the chosen tab fully visible. Only the strip
// scrolls — never the page (switchTab also runs on every re-render while the user edits).
function revealActiveTab() {
  const btn = document.querySelector('.tab-btn.active'), nav = btn && btn.parentElement;
  if (!nav || nav.scrollWidth <= nav.clientWidth) return;
  const left = btn.offsetLeft - nav.offsetLeft, right = left + btn.offsetWidth;
  const fade = 24;   // the strip's edges fade out — a tab under the fade counts as hidden
  if (left - fade >= nav.scrollLeft && right + fade <= nav.scrollLeft + nav.clientWidth) return;
  // Scroll to the tab's own snap position (its start, less the strip's scroll-padding): any
  // other offset would be pulled back to the nearest snap point by scroll-snap
  const padStart = parseFloat(getComputedStyle(nav).scrollPaddingInlineStart) || 0;
  nav.scrollLeft = Math.max(0, left - padStart);
}
// DataTables binds window resize/scroll handlers that keep a table (and every row) alive after
// #content is replaced, so release it first (CERT-ARCH-1)
function releaseTables(c) {
  if (!c || typeof $ === 'undefined' || !$.fn.DataTable) return;
  c.querySelectorAll('table').forEach(t => { if ($.fn.DataTable.isDataTable(t)) $(t).DataTable().destroy(); });
}
function switchTab(tab) {
  currentTab = tab;
  const tabs = ['dashboard','insights','accounts','income','savings','fixed','semifixed','variable','unexpected','nextmonth','lending'];
  document.querySelectorAll('.tab-btn').forEach((b,i)=>{ b.classList.toggle('active',tabs[i]===tab);
    if (tabs[i]===tab) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });   // CERT-UX-8
  revealActiveTab();
  const c = document.getElementById('content');
  releaseTables(c);
  const titles = {income:'Income',savings:'Savings',fixed:'Fixed Expenses',semifixed:'Bills & Utilities',
                  variable:'Variable Expenses',unexpected:'Unexpected Expenses',lending:'Lending & Borrowing',
                  nextmonth:'Carry to Next Month'};
  // the account list feeds the Account Used dropdowns: read it (read-only) once a month is open
  if (currentFileId && planState === 'idle' && [...EXPENSE_SECTIONS, 'nextmonth'].includes(tab)) loadPlan();
  if (tab==='dashboard') renderDashboard(c); else if (tab==='insights') renderInsights(c);
  else if (tab==='accounts') renderAccounts(c); else renderSheet(c, tab, titles[tab]);
}

// Single source of truth for every number on the dashboard and in the Excel export.
// Rules: income counts Paid, expenses count Paid, savings count Saved − Withdrawn;
// Lending & Next Month are kept separate. Takes any month's data (used for the comparison too).
const EXPENSE_SECTIONS = ['fixed','semifixed','variable','unexpected'];
const LOAN_SECTIONS    = ['fixed','semifixed'];
const EMI_GUIDELINE_PCT = 40;
function emiAboveGuideline(t) {
  if (!t.q || !t.q.emiPct) return false;
  const [n, d] = t.q.emiPct;
  return BigInt(n) * 100n > BigInt(d) * BigInt(EMI_GUIDELINE_PCT);
}   // common lender rule of thumb (not an RBI regulation — see docs/research): total EMIs under ~40% of income
function computeTotals(d = data) {
  const by = (k, st) => sumIf(d[k] || [], 'amount', 'status', st);
  const t = {
    incomePaid:     by('income','Paid'),
    incomePending:  by('income','Pending'),
    incomeDelayed:  by('income','Delayed'),
    saved:          by('savings','Saved'),
    savingsPending: by('savings','Pending'),
    withdrawn:      by('savings','Withdrawn'),
    savingsTarget:  sum(d.savings || [], 'targetAmount'),
    cat: {},
  };
  t.incomeExpected = addMoney(t.incomePaid, t.incomePending, t.incomeDelayed);
  EXPENSE_SECTIONS.forEach(k => t.cat[k] = { paid: by(k,'Paid'), pending: by(k,'Pending'), delayed: by(k,'Delayed') });
  const total = f => addMoney(...EXPENSE_SECTIONS.map(k => t.cat[k][f]));
  t.expPaid    = total('paid');
  t.expPending = total('pending');
  t.expDelayed = total('delayed');

  // A Withdrawn row is money taken back out of savings: it lowers net savings and
  // returns to the balance. Net savings can go negative when drawing on older savings.
  t.netSaved = addMoney(t.saved, -t.withdrawn);

  // Net Balance = Paid Income − Paid Expenses − Net Saved
  t.net = addMoney(t.incomePaid, -t.expPaid, -t.netSaved);
  // Projected month-end: as if every expected income arrives and every bill / planned saving goes out
  t.expAll    = addMoney(t.expPaid, t.expPending, t.expDelayed);
  t.projected = addMoney(t.incomeExpected, -t.expAll, -t.netSaved, -t.savingsPending);
  // Share of received income already spent or saved (null when nothing received yet)
  t.usedPct = t.incomePaid > 0 ? addMoney(t.expPaid, t.netSaved) / t.incomePaid * 100 : null;
  // F-31 Savings rate: share of the income received this month that was kept as (net) savings
  t.savingsRate = t.incomePaid > 0 ? t.netSaved / t.incomePaid * 100 : null;
  t.savingsPct = t.savingsTarget > 0 ? Math.max(0, t.netSaved) / t.savingsTarget * 100 : null;
  // exact ratios for display (pctText) and threshold checks — the floats above are for bars and sorting
  t.q = {
    usedPct:     t.incomePaid > 0 ? moneyRatio(addMoney(t.expPaid, t.netSaved), t.incomePaid) : null,
    savingsRate: t.incomePaid > 0 ? moneyRatio(t.netSaved, t.incomePaid) : null,
    savingsPct:  t.savingsTarget > 0 ? moneyRatio(Math.max(0, t.netSaved), t.savingsTarget) : null,
  };

  // Loans: Fixed / Semi Fixed rows with a loan number or a total loan amount.
  // Amount is the monthly EMI, Pending Amount the principal still outstanding.
  // (amounts are judged after rounding to paise, like every other money value: "0.001" is ₹0.00)
  const loans = LOAN_SECTIONS.flatMap(k => (d[k] || []).filter(r => String(r.loanNumber ?? '').trim() !== '' || toPaise(r.totalLoanAmount) > 0));
  const withTotal = loans.filter(r => toPaise(r.totalLoanAmount) > 0);
  const rated     = loans.filter(r => rateNum(r.interestRate) > 0 && toPaise(r.pendingAmount) > 0);
  t.loanCount     = loans.length;
  t.emi           = sum(loans, 'amount');
  t.loanRemaining = sum(loans, 'pendingAmount');
  t.loanTotal     = sum(withTotal, 'totalLoanAmount');
  t.loanRepaidPct = t.loanTotal > 0
    ? Math.min(100, Math.max(0, addMoney(t.loanTotal, -sum(withTotal, 'pendingAmount')) / t.loanTotal * 100)) : null;
  t.emiPct        = t.incomeExpected > 0 ? t.emi / t.incomeExpected * 100 : null;
  // Interest rate weighted by what's still outstanding ("8.5%", "8.5 % p.a." → 8.5)
  const ratedBase = sum(rated, 'pendingAmount');
  t.loanRate      = ratedBase > 0 ? rated.reduce((s, r) => s + rateNum(r.interestRate) * toNum(r.pendingAmount), 0) / ratedBase : null;
  t.q.emiPct        = t.incomeExpected > 0 ? moneyRatio(t.emi, t.incomeExpected) : null;
  t.q.loanRepaidPct = t.loanTotal > 0
    ? [Math.min(paiseOf(t.loanTotal), Math.max(0, paiseOf(t.loanTotal) - toPaise(sum(withTotal, 'pendingAmount')))), paiseOf(t.loanTotal)] : null;
  t.q.loanRate      = ratedBase > 0 ? loanRateRatio(rated) : null;

  // Where the money went: paid expenses grouped by Category (case-insensitive), with Subcategory detail
  const groups = new Map();
  EXPENSE_SECTIONS.forEach(k => (d[k] || []).filter(r => sameText(r.status, 'Paid')).forEach(r => {
    const name = String(r.category ?? '').trim() || 'Uncategorized';
    const g = groups.get(name.toLowerCase()) || { name, paise: 0, subs: new Map() };
    g.paise += toPaise(r.amount);
    const sub = String(r.subcategory ?? '').trim();
    if (sub) {
      const sg = g.subs.get(sub.toLowerCase()) || { name: sub, paise: 0 };
      sg.paise += toPaise(r.amount);
      g.subs.set(sub.toLowerCase(), sg);
    }
    groups.set(name.toLowerCase(), g);
  }));
  t.categories = [...groups.values()]
    .map(g => ({ name: g.name, amount: g.paise / 100,
                 subs: [...g.subs.values()].map(x => ({ name: x.name, amount: x.paise / 100 }))
                                           .filter(x => x.amount > 0).sort((a, b) => b.amount - a.amount) }))
    .filter(g => g.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  // Lending: what's still open is amount − returned on entries not marked Fully Paid
  // that still have something outstanding (same rule as the due-date alerts).
  // Money owed TO you and money YOU owe are kept apart — adding them together means nothing.
  const lend = d.lending || [];
  const open = isLendOpen;
  const openBal = type => addMoney(...lend.filter(r => sameText(r.type, type) && open(r)).map(lendBalance));
  t.lent      = sumIf(lend, 'amount', 'type', 'Lent');
  t.borrowed  = sumIf(lend, 'amount', 'type', 'Borrowed');
  t.toReceive = openBal('Lent');
  t.toPay     = openBal('Borrowed');
  t.lendSettled = lend.filter(r => !open(r)).length;
  t.lendOpen    = lend.length - t.lendSettled;
  return t;
}

// A lending entry is open until it is marked Fully Paid or nothing is left to return
function isLendOpen(r) { return !sameText(r.status, 'Fully Paid') && lendBalance(r) > 0; }

// ── DUE-DATE ALERTS ───────────────────────────────────────────────────────
const DUE_SOON_DAYS = 3;
// "Date To Pay" is free text: a day of the month ("5", "5th", "every 5th") falls in the
// month being viewed; full dates ("2026-10-05", "05/10/2026" as dd/mm/yyyy) are taken as-is.
// A real calendar date or null — "31/02/2026" is rejected rather than rolled over to 3 March
function calendarDate(y, mo, d) {
  const dt = new Date(y, mo - 1, d);
  return (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) ? dt : null;
}
function parseDueDate(v) {
  const s = String(v ?? '').trim();
  let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)))           return calendarDate(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/))) return calendarDate(+m[3], +m[2], +m[1]);
  if ((m = s.match(/^(?:on\s+|every\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s+of\s+(?:every|each)\s+month)?$/i))) {
    const day = +m[1];
    if (day < 1 || day > 31) return null;
    const last = new Date(currentMonth.year, currentMonth.month + 1, 0).getDate();
    return new Date(currentMonth.year, currentMonth.month, Math.min(day, last));   // "31st" → 30 Nov
  }
  return null;
}
// Unpaid bills and open lending entries that are overdue or due within DUE_SOON_DAYS
function computeDueAlerts(d = data, today = new Date()) {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = due => Math.round((due - t0) / 86400000);   // round() absorbs DST hour shifts
  const out = [];
  const sectionLabel = { fixed:'Fixed', semifixed:'Bills & Utilities' };
  LOAN_SECTIONS.forEach(k => (d[k] || []).forEach(r => {
    if (sameText(r.status, 'Paid')) return;
    const due = parseDueDate(r.dateToPay);
    if (due) out.push({ name: r.source || '—', what: sectionLabel[k], amount: toNum(r.amount), due, days: days(due) });
  }));
  (d.lending || []).forEach(r => {
    if (!isLendOpen(r)) return;
    const due = parseDueDate(r.dueDate);
    const what = sameText(r.type, 'Borrowed') ? 'To pay back' : 'To receive';
    if (due) out.push({ name: r.personName || '—', what, amount: lendBalance(r), due, days: days(due) });
  });
  return out.filter(a => a.days <= DUE_SOON_DAYS).sort((a, b) => a.days - b.days);
}

function noFileCardHtml() {
  return !currentFileId ? `<div class="load-card">
    <div class="load-card-title">${icon('folderOpen')} ${MONTHS[currentMonth.month]} ${currentMonth.year}</div>
    <div class="load-card-sub">No file loaded. Tap below to load or create from master template.</div>
    <button class="btn btn-primary" onclick="loadOrCreateCurrentMonth()">${icon('filePlus')} Load / Create Month File</button>
  </div>` : '';
}

function renderDashboard(c) {
  const t = computeTotals();
  const usedBar = t.usedPct === null ? 0 : Math.max(0, Math.min(100, t.usedPct));  // bar is kept in 0–100, the % text is not (DEFECT-03)
  const over    = t.usedPct !== null && t.usedPct > 100;

  const noFile = noFileCardHtml();

  const money = (v, cls) => v === 0 ? '<td class="num is-empty">-</td>' : `<td class="num ${v < 0 ? 'is-neg' : cls}">${fmt(v)}</td>`;
  const catLabels = { fixed:'Fixed', semifixed:'Bills & Utilities', variable:'Variable', unexpected:'Unexpected' };
  const head = (ic, label) => `<div class="stat-head"><span class="stat-ico">${icon(ic)}</span><div class="stat-label">${label}</div></div>`;
  const toPay = addMoney(t.expPending, t.expDelayed);

  const kpis = `
    <div class="dashboard-grid">
      <div class="stat-card balance">
        <div class="stat-head"><span class="stat-ico">${icon('wallet')}</span><div class="stat-label">Net Balance</div>${t.net < 0 ? `<span class="hero-tag neg">${icon('alertCircle')} Below zero</span>` : ''}</div>
        <div class="stat-value ${t.net>=0?'balance-pos':'balance-neg'}${lenCls(fmt(t.net))}">${fmt(t.net)}</div>
        <div class="stat-sub">Received − Paid Expenses − ${t.withdrawn > 0 ? 'Net Saved' : 'Saved'}</div>
        <div class="hero-usage">
          <div class="panel-row">
            <span>Spent + Saved vs Income Received</span>
            <strong>${pctText(t.q.usedPct)}</strong>
          </div>
          <div class="progress-bar" role="presentation"><div class="progress-fill" style="width:${usedBar}%"></div></div>
          ${over ? `<div class="over-note">${icon('alertCircle')} Over by ${fmt(-t.net)} — more spent/saved than received</div>` : ''}
        </div>
      </div>
      <div class="stat-card income">
        ${head('arrowDown', 'Income Received')}
        <div class="stat-value income${lenCls(fmt(t.incomePaid))}">${fmt(t.incomePaid)}</div>
        <div class="stat-sub">Expected total: <span class="v">${fmt(t.incomeExpected)}</span></div>
      </div>
      <div class="stat-card expenses">
        ${head('arrowUp', 'Total Expenses (Paid)')}
        <div class="stat-value expenses${lenCls(fmt(t.expPaid))}">${fmt(t.expPaid)}</div>
        ${toPay > 0 ? `<div class="stat-sub">Still to pay: <span class="is-pending">${fmt(toPay)}</span></div>` : ''}
      </div>
      <div class="stat-card savings">
        ${head('save', t.withdrawn > 0 ? 'Net Savings' : 'Total Savings')}
        <div class="stat-value savings${lenCls(fmt(t.netSaved))}">${fmt(t.netSaved)}</div>
        ${t.withdrawn > 0 ? `<div class="stat-sub">Saved ${fmt(t.saved)} − Withdrawn <span class="is-alert">${fmt(t.withdrawn)}</span></div>` : ''}
        <div class="stat-sub">Pending: <span class="is-pending">${fmt(t.savingsPending)}</span></div>
        ${t.savingsRate !== null ? `<div class="stat-sub savings-rate">Savings rate: <strong>${pctText(t.q.savingsRate)}</strong> of income received</div>` : ''}
        ${t.savingsPct !== null ? `
        <div class="stat-target">
          <div class="panel-row">
            <span>Target: ${fmt(t.savingsTarget)}</span>
            <strong>${pctText(t.q.savingsPct)}</strong>
          </div>
          <div class="progress-bar" role="presentation"><div class="progress-fill" style="width:${Math.min(100, t.savingsPct)}%"></div></div>
        </div>` : ''}
      </div>
      <div class="stat-card pending">
        ${head('clock', 'Pending Income')}
        <div class="stat-value pending${lenCls(fmt(t.incomePending))}">${fmt(t.incomePending)}</div>
        ${t.incomeDelayed>0?`<div class="stat-sub is-alert">Delayed: ${fmt(t.incomeDelayed)}</div>`:''}
      </div>
      <div class="stat-card projected">
        ${head('trendingUp', 'Projected Month-End')}
        <div class="stat-value ${t.projected>=0?'balance-pos':'balance-neg'}${lenCls(fmt(t.projected))}">${fmt(t.projected)}</div>
        <div class="stat-sub">If all expected income arrives and every bill &amp; saving is done</div>
      </div>
    </div>`;

  const breakdown = `
    ${sectionHead('list', 'Expense Breakdown')}
    <div class="sheet-table">
      <div class="breakdown-table-wrap"><table class="bd-table">
        <thead><tr><th>Category</th><th class="num is-paid">Paid</th><th class="num is-pending">Pending</th><th class="num is-delayed">Delayed</th></tr></thead>
        <tbody>
          ${EXPENSE_SECTIONS.map(k => `<tr>
            <td>${catLabels[k]}</td>
            ${money(t.cat[k].paid,'is-paid')}${money(t.cat[k].pending,'is-pending')}${money(t.cat[k].delayed,'is-delayed')}
          </tr>`).join('')}
          <tr class="total-row">
            <td>Total Expenses</td>
            <td class="num is-paid">${fmt(t.expPaid)}</td>
            <td class="num is-pending">${fmt(t.expPending)}</td>
            <td class="num is-delayed">${fmt(t.expDelayed)}</td>
          </tr>
          <tr>
            <td>Savings <span class="td-note">(${t.withdrawn > 0 ? 'Saved − Withdrawn' : 'Saved'} / Pending)</span></td>
            ${money(t.netSaved,'is-paid')}${money(t.savingsPending,'is-pending')}<td class="num is-empty">-</td>
          </tr>
        </tbody>
      </table></div>
    </div>`;

  const lending = (()=>{
    const lend = data.lending || [];
    if (lend.length === 0) return '';
    return `
      ${sectionHead('users', 'Lending & Borrowing', 'not included in salary calculations')}
      <div class="dash-panel">
        <div class="mini-grid">
          ${miniStat('Total Lent', fmt(t.lent), '--accent2')}
          ${miniStat('Total Borrowed', fmt(t.borrowed), '--accent3')}
          ${miniStat('To Receive', fmt(t.toReceive), '--paid')}
          ${miniStat('To Pay', fmt(t.toPay), '--delayed')}
        </div>
        <div class="panel-foot panel-meta">
          <span>${icon('checkCircle')} Settled: <strong class="is-paid">${t.lendSettled}</strong></span>
          <span>${icon('clock')} Open: <strong class="is-pending">${t.lendOpen}</strong></span>
          <span>${icon('list')} Total entries: <strong>${lend.length}</strong></span>
        </div>
      </div>`;
  })();

  const nextMonth = (()=>{
    const nm = data.nextmonth || [];
    const stagedRows = nm.filter(r => sameText(r.status, 'Staged'));
    if (stagedRows.length === 0) return '';
    const total = sum(stagedRows, 'amount');
    return `
      ${sectionHead('arrowRightCircle', 'Carry to Next Month', 'not included in this month\'s balance')}
      <div class="dash-panel">
        <div class="mini-grid">
          ${miniStat('Staged Entries', stagedRows.length, '--accent3')}
          ${miniStat('Total Amount', fmt(total), '--accent3')}
        </div>
        <div class="panel-foot">${nextSyncBannerHtml()}</div>
      </div>`;
  })();

  // Same order on screen and for screen readers: key figures first, then what's due soon
  c.innerHTML = noFile + kpis + dueAlertsHtml() + `
    <div class="dash-cols">
      <div class="dash-col">
        ${breakdown}
        ${comparisonHtml(t)}
      </div>
      <div class="dash-col">
        ${categoryChartHtml(t)}
        ${loansHtml(t)}
        ${lending}
        ${nextMonth}
      </div>
    </div>
    ${currentFileId ? `<button class="btn btn-export dash-export" onclick="exportExcel()">${icon('sheet')} Export Excel</button>` : ''}`;
}

// ── DASHBOARD SECTIONS ────────────────────────────────────────────────────
// Size class for an amount by its length, so long figures shrink instead of wrapping mid-number
// Percentages for display (decision A-1, 2026-12-28): computed EXACTLY from whole paise as
// n ÷ d × mult, rounded half away from zero (0.15 → "0.2", −0.15 → "−0.2"). Never toFixed on a
// float ratio: 0.4 × 100 is 40.00000000000001 in floating point, and exact .x5 ties came out
// either way. `v` is [n, d] or [n, d, mult] (mult defaults to 100); negatives use the same "−"
// as money, and never "−0.0%". A plain number (no exact ratio known) is still accepted.
function ratioText(n, d, dp = 1, mult = 100n) {
  n = BigInt(n); d = BigInt(d);
  if (d === 0n) return null;
  if (d < 0n) { n = -n; d = -d; }
  const neg = n < 0n, scale = 10n ** BigInt(dp);
  const num = (neg ? -n : n) * BigInt(mult) * scale;
  let q = num / d;
  if ((num % d) * 2n >= d) q += 1n;                    // ties go up in magnitude
  const digits = q.toString().padStart(dp + 1, '0');
  const txt = dp ? digits.slice(0, -dp) + '.' + digits.slice(-dp) : digits;
  return (neg && q !== 0n ? '−' : '') + txt;
}
function pctText(v, dp = 1) {
  if (Array.isArray(v)) { const t = ratioText(v[0], v[1], dp, v[2] ?? 100n); return t === null ? '—' : t + '%'; }
  if (v === null || v === undefined || !isFinite(v)) return '—';
  const s = Math.abs(v).toFixed(dp);
  return (v < 0 && Number(s) !== 0 ? '−' : '') + s + '%';
}
// Whole paise of a money value (money values always hold whole paise within the supported range)
function paiseOf(v) { return Math.round(v * 100); }
// Exact ratio a ÷ b of two money values, for pctText
function moneyRatio(a, b) { return b ? [paiseOf(a), paiseOf(b)] : null; }
function lenCls(text) { const n = String(text).length; return n >= 18 ? ' len-xl' : n >= 14 ? ' len-l' : ''; }
function sectionHead(ic, title, note) {
  return `<div class="section-head">${icon(ic)} ${title}${note ? `<span class="section-note">— ${note}</span>` : ''}</div>`;
}
function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }

function dueAlertsHtml() {
  if (!currentFileId) return '';
  const alerts = computeDueAlerts();
  if (alerts.length === 0) return '';
  const when = a => a.days < 0 ? `Overdue by ${plural(-a.days, 'day')}`
                  : a.days === 0 ? 'Due today'
                  : `Due in ${plural(a.days, 'day')}`;
  return `${sectionHead('bell', 'Due Soon', `unpaid, overdue or due within ${DUE_SOON_DAYS} days`)}
    <div class="dash-panel due-list">
      ${alerts.map(a => `<div class="due-item ${a.days < 0 ? 'overdue' : 'soon'}">
        ${icon(a.days < 0 ? 'alertCircle' : 'clock', 'due-ico')}
        <div class="due-main">
          <div class="due-name">${escHtml(a.name)}</div>
          <div class="due-sub">${escHtml(a.what)} · ${fmtDate(a.due.getFullYear()+'-'+String(a.due.getMonth()+1).padStart(2,'0')+'-'+String(a.due.getDate()).padStart(2,'0'))}</div>
        </div>
        <div class="due-right">
          <div class="due-amt">${fmt(a.amount)}</div>
          <div class="due-when">${when(a)}</div>
        </div>
      </div>`).join('')}
    </div>`;
}

// Horizontal bar list — one series (amount), so one hue; bars share a baseline and
// are scaled to the largest category. Tap a category to see its subcategories.
const CATEGORY_LIMIT = 8;
function categoryChartHtml(t) {
  let cats = t.categories;
  if (cats.length === 0) return '';
  if (cats.length > CATEGORY_LIMIT) {
    const rest = cats.slice(CATEGORY_LIMIT - 1);
    cats = [...cats.slice(0, CATEGORY_LIMIT - 1),
            { name: `Other (${rest.length})`, amount: addMoney(...rest.map(c => c.amount)),
              subs: rest.map(c => ({ name: c.name, amount: c.amount })) }];
  }
  const total = addMoney(...cats.map(c => c.amount));
  const max   = Math.max(...cats.map(c => c.amount));
  const row = c => {
    const share = [paiseOf(c.amount), paiseOf(total)];
    const small = BigInt(share[0]) * 10n < BigInt(share[1]);          // under 10 %: one decimal
    const head = `<div class="cat-top">
        <span class="cat-name">${escHtml(c.name)}${c.subs.length ? icon('chevronRight', 'cat-chev') : ''}</span>
        <span class="cat-amt">${fmt(c.amount)}<span class="cat-pct">${pctText(share, small ? 1 : 0)}</span></span>
      </div>
      <div class="cat-track"><div class="cat-bar" style="width:${Math.max(1, c.amount / max * 100)}%"></div></div>`;
    const tip = `${escAttr(c.name)}: ${fmt(c.amount)} · ${pctText(share)} of paid expenses`;
    if (!c.subs.length) return `<div class="cat-row" title="${tip}">${head}</div>`;
    return `<details class="cat-row"><summary title="${tip}">${head}</summary>
      <div class="cat-subs">${c.subs.map(x => `<div class="cat-sub"><span>${escHtml(x.name)}</span><span>${fmt(x.amount)}</span></div>`).join('')}</div>
    </details>`;
  };
  return `${sectionHead('chartBar', 'Spending by Category', `paid expenses, ${fmt(total)}`)}
    <div class="dash-panel cat-chart">${cats.map(row).join('')}</div>`;
}

// Tone = semantic colour of the value; the label always states what it is
const MINI_TONE = { '--accent2':'tone-danger', '--accent3':'tone-info', '--paid':'tone-success', '--pending':'tone-warning', '--delayed':'tone-alert' };
function miniStat(label, value, color) {
  return `<div class="mini-stat"><div class="mini-label">${label}</div><div class="mini-value${color ? ' ' + MINI_TONE[color] : ''}${lenCls(value)}">${value}</div></div>`;
}

function loansHtml(t) {
  if (t.loanCount === 0) return '';
  // decision A-2 (2026-12-28): exactly 40 % is "Within"; only MORE than 40 % is "Above".
  // Compared exactly (EMI × 100 > income × 40, in paise), never on the floating-point %.
  const high = emiAboveGuideline(t);
  return `${sectionHead('bank', 'Loans & EMIs', plural(t.loanCount, 'loan'))}
    <div class="dash-panel">
      <div class="mini-grid">
        ${miniStat('EMIs This Month', fmt(t.emi), '--accent2')}
        ${miniStat('Principal Remaining', fmt(t.loanRemaining), '--pending')}
        ${miniStat('Repaid', pctText(t.q.loanRepaidPct), '--paid')}
        ${miniStat('Avg Interest', pctText(t.q.loanRate, 2))}
      </div>
      <div class="panel-foot">
        <div class="panel-row">
          <span class="muted">EMI burden vs expected income</span>
          <strong>${pctText(t.q.emiPct)}</strong>
        </div>
        <div class="progress-bar" role="presentation"><div class="progress-fill${high ? ' is-alert' : ''}" style="width:${t.emiPct === null ? 0 : Math.min(100, t.emiPct)}%"></div></div>
        ${t.emiPct === null ? '' : `<div class="status-line ${high ? 'tone-alert' : 'tone-success'}">
          ${icon(high ? 'alertCircle' : 'checkCircle')} ${high ? 'Above' : 'Within'} the ${EMI_GUIDELINE_PCT}% lender guideline
          <span class="status-note">A common lending rule of thumb, not an RBI rule</span></div>`}
      </div>
    </div>`;
}

// This month vs the previous month's file. For money going out, up is shown as bad.
function comparisonHtml(t) {
  if (!prevMonth || !currentFileId) return '';
  const p = prevMonth.totals;
  const rows = [
    ['Income Received', t.incomePaid, p.incomePaid, true],
    ['Expenses Paid',   t.expPaid,    p.expPaid,    false],
    ...EXPENSE_SECTIONS.map(k => [`<span class="cmp-indent">${{fixed:'Fixed',semifixed:'Bills & Utilities',variable:'Variable',unexpected:'Unexpected'}[k]}</span>`,
                                  t.cat[k].paid, p.cat[k].paid, false]),
    ['Net Savings',     t.netSaved,   p.netSaved,   true],
    ['Net Balance',     t.net,        p.net,        true],
  ];
  const change = (cur, prev, upIsGood) => {
    const diff = addMoney(cur, -prev);
    if (diff === 0) return `<span class="tone-muted">No change</span>`;
    const good = (diff > 0) === upIsGood;
    const dP = Math.abs(paiseOf(diff)), pP = Math.abs(paiseOf(prev));
    const pct  = prev !== 0 ? ` (${pctText([dP, pP], BigInt(dP) * 10n < BigInt(pP) ? 1 : 0)})` : '';   // < 10 %: one decimal
    return `<span style="color:var(${good ? '--paid' : '--delayed'})">${icon(diff > 0 ? 'arrowUp' : 'arrowDown')}${fmt(Math.abs(diff))}${pct}</span>`;
  };
  const short = prevMonth.label.slice(0, 3);
  return `${sectionHead('trendingUp', 'Compared to ' + prevMonth.label)}
    <div class="sheet-table"><div class="breakdown-table-wrap"><table class="cmp-table">
      <thead><tr><th><span class="sr-only">Item</span></th><th class="num">${short}</th><th class="num">${MONTHS[currentMonth.month].slice(0,3)} <span class="sub">/ change</span></th></tr></thead>
      <tbody>${rows.map(([label, cur, prev, upIsGood]) => `<tr>
        <td>${label}</td>
        <td class="num prev">${fmt(prev)}</td>
        <td class="num">${fmt(cur)}<div class="cmp-change">${change(cur, prev, upIsGood)}</div></td>
      </tr>`).join('')}</tbody>
    </table></div></div>`;
}

// ── ROW-CARD CONFIG (used for mobile card view) ───────────────────────────
const PRIMARY_FIELD = {
  income:'source', savings:'source', fixed:'source', semifixed:'source',
  variable:'source', unexpected:'source', lending:'personName', nextmonth:'source'
};
const META_FIELD = {
  income:'category', savings:'category', fixed:'category', semifixed:'category',
  variable:'category', unexpected:'category', lending:'type', nextmonth:'targetSection'
};
const DATE_FIELD = {
  income:'dateReceived', savings:'date', fixed:'datePaid', semifixed:'datePaid',
  variable:'date', unexpected:'date', lending:'dateGiven', nextmonth:'date'
};
const PAYMENT_FIELD = {
  income:'paymentMode', savings:'paymentMode', fixed:'paymentMode', semifixed:'paymentMode',
  variable:'paymentMode', unexpected:'paymentMode', lending:'mode', nextmonth:'paymentMode'
};
const ACCOUNT_FIELD = {
  income:'accountReceived', savings:'accountUsed', fixed:'accountUsed', semifixed:'accountUsed', variable:'accountUsed',
  unexpected:'accountUsed', lending:'accountUsed', nextmonth:'accountUsed'
};
// "2026-10-02" → "02 Oct 2026"; anything else is shown as-is
function fmtDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  if (!m) return v || '';
  return new Date(+m[1], +m[2]-1, +m[3]).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
}
// Collapsed-card detail line: date · payment mode · account (always shown, "—" when empty)
function cardDetailsHtml(key, row) {
  const bits = [
    ['calendar',   DATE_FIELD[key]    ? fmtDate(row[DATE_FIELD[key]]) : null],
    ['creditCard', PAYMENT_FIELD[key] ? row[PAYMENT_FIELD[key]]       : null],
    ['bank',       ACCOUNT_FIELD[key] ? fieldValue(row, ACCOUNT_FIELD[key]) : null],
  ].filter(([, v]) => v !== null);
  return bits.map(([name, v]) =>
    `<span class="row-card-chip${v ? '' : ' empty'}">${icon(name)} ${escHtml(v || '—')}</span>`
  ).join('');
}
// <option>s for a select cell. A stored value that isn't in the list (e.g. "paid" typed in
// master.json) is kept as an extra option so the cell shows what is really saved.
function selectOptions(col, current) {
  const opts = colOpts(col);
  let cur  = String(current ?? '');
  // Apply To written as e.g. " semi FIXED " is the same section as "Semi Fixed" (that is how it is
  // carried): select that option rather than adding a second "Bills & Utilities". Display only —
  // the stored text changes only if the user picks another value.
  if (col.key === 'targetSection' && !opts.includes(cur)) cur = opts.find(o => sameText(o, cur)) ?? cur;
  const extra = cur !== '' && !opts.includes(cur) ? [cur] : [];
  const label = o => {
    if (col.key === 'targetSection') return targetLabel(o);
    if (o !== cur || !ACCOUNT_FIELDS.includes(col.key)) return o;
    const a = accountResolver()(o);
    return !a ? o : a.archived ? `${o} (archived)` : accountKey(a.name) !== accountKey(o) ? `${o} (now ${a.name})` : o;
  };
  const optHtml = o => `<option value="${escAttr(o)}"${o === cur ? ' selected' : ''}>${escHtml(label(o))}</option>`;
  return `<option value="">—</option>` + extra.map(optHtml).join('') + optionsHtml(col, opts, optHtml);
}
function statusSlug(s) { return (s||'empty').toString().toLowerCase().replace(/[^a-z0-9]+/g,'-'); }
function isMobileView() { return window.matchMedia('(max-width: 767px)').matches; }
function escAttr(v) { return escHtml(v); }
// Accessibility helpers: attach an id (for <label for>) or an aria-label to the first
// form control in an HTML snippet. Markup-only; values and handlers are untouched.
function withId(html, id)     { return html.replace(/<(input|select|textarea)\b/, m => `${m} id="${escAttr(id)}"`); }
function withName(html, name) { return html.replace(/<(input|select|textarea)\b/, m => `${m} aria-label="${escAttr(name)}"`); }
function escHtml(v) { return (v ?? '').toString().replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

// ── SECTION FILTER (view only) ─────────────────────────────────────────────
// Narrows the rows shown in the open section. It never changes `data`, totals or what is
// saved; Edit/Delete keep addressing rows by _id. Matching is against the row's own values
// (not the DOM), so it also finds text typed into inline inputs and rows on other pages.
let sectionFilters = {};
const normMinus = t => t.replace(/\u2212/g, '-');   // the on-screen "−" and a typed "-" match each other
function filterTokens(q) { return normMinus(String(q || '').toLowerCase()).split(/\s+/).filter(Boolean); }
function rowMatchesFilter(row, tokens, schema) {
  if (!tokens.length) return true;
  const parts = [];
  (schema || []).forEach(col => {
    const v = row[col.key];
    if (v === undefined || v === null || v === '') return;
    parts.push(String(v));
    if (col.key === 'targetSection') parts.push(targetLabel(v));   // found by the name shown too
    if (col.type === 'number' || col.type === 'readonly') {
      const n = toNum(v);
      if (Number.isFinite(n)) parts.push(fmt(n), round2(n).toFixed(2));
    }
  });
  const hay = normMinus(parts.join(' \u0001 ').toLowerCase());
  return tokens.every(t => hay.includes(t));
}
function sectionFilterHtml(key, title, total) {
  if (!total) return '';
  const q = sectionFilters[key] || '';
  return `<div class="sheet-filter" role="search">
      <label class="sr-only" for="sectionFilter">Filter ${escHtml(title)}</label>
      <span class="filter-ico" aria-hidden="true">${icon('search')}</span>
      <input id="sectionFilter" class="form-input filter-input" type="search" autocomplete="off"
             placeholder="Filter by name, category, status or amount" value="${escAttr(q)}"
             oninput="applySectionFilter('${key}', this.value)">
      <span id="filterCount" class="filter-count" aria-live="polite"></span>
    </div>`;
}
// id → row for one section, built once per synchronous pass (a filter keystroke or a table draw)
// instead of a data[key].find(...) per row, which made one keystroke O(n²) (CERT-ARCH-2)
let rowIndexMemo = null;
function rowById(key) {
  const rows = data[key] || [];
  if (!rowIndexMemo || rowIndexMemo.rows !== rows) {
    const map = new Map();
    rows.forEach(r => { if (!map.has(r._id)) map.set(r._id, r); });
    rowIndexMemo = { rows, map };
    queueMicrotask(() => { rowIndexMemo = null; });
  }
  return rowIndexMemo.map;
}
function applySectionFilter(key, q) {
  sectionFilters[key] = q;
  if (currentTab !== key) return;
  const schema = SCHEMAS[key] || [], rows = data[key] || [], tokens = filterTokens(q);
  const shown = rows.filter(r => rowMatchesFilter(r, tokens, schema)).length;
  const table = document.querySelector('#content #dataTable');
  if (table && typeof $ !== 'undefined' && $.fn.DataTable && $.fn.DataTable.isDataTable(table)) {
    const dt = $(table).DataTable();
    dt.rows().nodes().toArray().forEach(tr => { tr.hidden = false; });   // DataTables does the hiding now
    dt.draw();
  }
  else if (table) {   // table not enhanced yet (first 50 ms): filter the plain rows
    table.querySelectorAll('tr[data-id]').forEach(tr => {
      const row = rowById(key).get(tr.dataset.id);
      tr.hidden = !!row && !rowMatchesFilter(row, tokens, schema);
    });
  }
  document.querySelectorAll('#content .row-card[data-id]').forEach(card => {
    const row = rowById(key).get(card.dataset.id);
    card.hidden = !!row && !rowMatchesFilter(row, tokens, schema);
  });
  const count = document.getElementById('filterCount');
  if (count) count.textContent = tokens.length ? `Showing ${shown} of ${rows.length}` : '';
  const none = document.getElementById('filterNone');
  if (none) none.hidden = !!table || !(tokens.length && shown === 0);   // the table says it itself
}
// DataTables applies this to the section table on every draw
let dtFilterRegistered = false;
function registerTableFilter() {
  if (dtFilterRegistered || typeof $ === 'undefined' || !$.fn.dataTable) return;
  dtFilterRegistered = true;
  $.fn.dataTable.ext.search.push((settings, _searchData, index) => {
    if (settings.nTable.id !== 'dataTable') return true;
    const tokens = filterTokens(sectionFilters[currentTab]);
    if (!tokens.length) return true;
    const tr = settings.aoData[index] && settings.aoData[index].nTr;
    const row = tr && rowById(currentTab).get(tr.dataset.id);
    return !row || rowMatchesFilter(row, tokens, SCHEMAS[currentTab] || []);
  });
}

function renderSheet(c, key, title) {
  releaseTables(c);
  if (!currentFileId) { c.innerHTML = noFileCardHtml(); return; }
  const rows    = data[key]    || [];
  // If all rows have been deleted, restore schema from master cache so new rows get correct headers
  if (rows.length === 0 && SCHEMAS_MASTER[key] && SCHEMAS_MASTER[key].length > 1) {
    SCHEMAS[key] = JSON.parse(JSON.stringify(SCHEMAS_MASTER[key]));
  }
  const schema = SCHEMAS[key] || [];

  accountOptsMemo = new Map();
  try {
    if (isMobileView()) renderSheetCards(c, key, title, rows, schema);
    else renderSheetTable(c, key, title, rows, schema);
  } finally { accountOptsMemo = null; }
  if (key === 'nextmonth') c.insertAdjacentHTML('afterbegin', nextSyncBannerHtml());
}

function renderSheetTable(c, key, title, rows, schema) {

  const thead = schema.map(col=>`<th>${col.label}</th>`).join('')+'<th></th>';
  const tbody = rows.length===0 ? '' : rows.map((row,ri)=>{
      const id = row._id;
      return `<tr data-id="${id}">${schema.map(col=>withName(cellHtml(col, row, ri, id), col.label)).join('')}<td><button class="delete-btn" onclick="deleteRow('${key}','${id}')" title="Delete" aria-label="Delete row ${ri+1}">${icon('x')}</button></td></tr>`;
    }).join('');
  function cellHtml(col, row, ri, id) {
        const v=escHtml(row[col.key]);
        if (col.type==='sno')      return `<td class="td-sno">${ri+1}</td>`;
        if (col.type==='readonly') return `<td class="td-readonly">${moneyText(row[col.key])||'—'}</td>`;
        if (col.type==='select')   return `<td><select class="inline-select${col.key === 'status' ? ' status-' + statusSlug(row[col.key]) : ''}" onchange="updateCell('${key}','${id}','${col.key}',this.value,this)">${selectOptions(col, fieldValue(row, col.key))}</select></td>`;
        if (col.type==='number')   return `<td>${moneyInput('inline-input w-fixed', row[col.key], `updateCell('${key}','${id}','${col.key}',this.value,this)`)}</td>`;
        if (col.type==='date')     return `<td><input class="inline-input w-fixed" type="date" value="${v}" onchange="updateCell('${key}','${id}','${col.key}',this.value,this)"></td>`;
        if (col.type==='textarea') return `<td><input class="inline-input w-long" type="text" value="${v}" onchange="updateCell('${key}','${id}','${col.key}',this.value,this)"></td>`;
        return `<td><input class="inline-input w-text" type="text" value="${v}" onchange="updateCell('${key}','${id}','${col.key}',this.value,this)"></td>`;
  }

  // Empty state: show table with headers + a "no entries" row so column structure is always visible
  const emptyTbody = rows.length===0
    ? `<tr><td colspan="${schema.length+1}" class="td-empty">No entries yet — tap Add Entry to get started.</td></tr>`
    : '';

  c.innerHTML = `
    <div class="add-entry-center">
      <button class="add-entry-btn" onclick="showAddRow('${key}','${title}')">${icon('plus')} Add Entry</button>
    </div>
    <div class="section-head">${title}</div>
    ${sectionFilterHtml(key, title, rows.length)}
    <p id="filterNone" class="filter-none" hidden>No entries match this filter.</p>
    <div class="sheet-table">
      <div class="table-scroll"><table id="dataTable"><thead><tr>${thead}</tr></thead><tbody>${rows.length===0 ? emptyTbody : tbody}</tbody></table></div>
    </div>`;

  // Only init DataTables when there are actual rows — prevents DataTables from interfering with empty-state row
  // The init is deferred, so bind it to THIS table: if the user switched tab in the meantime the
  // element is gone and initialising '#dataTable' would hit another tab's table (BUG-017)
  if (rows.length > 0) {
    const table = c.querySelector('#dataTable');
    setTimeout(()=>{
      if (!table || !table.isConnected) return;
      if (typeof $ === 'undefined' || !$.fn.DataTable) return;   // library failed to load: plain table still works
      if ($.fn.DataTable.isDataTable(table)) $(table).DataTable().destroy();
      registerTableFilter();
      $(table).DataTable({
        dom:'lrtip',   // searching on for the section filter, but without DataTables' own box
        paging:true, searching:true, ordering:false,
        language:{ zeroRecords:'No entries match this filter.' },
        pageLength:10, lengthChange:true,
        scrollX:true, scrollY:'60vh', scrollCollapse:true, fixedHeader:true
      });
      if (sectionFilters[key]) applySectionFilter(key, sectionFilters[key]);
    }, 50);
  }
}

// ── MOBILE: render rows as expandable cards ──────────────────────────────
let cardFieldSeq = 0;
function renderCardField(col, row, key, id) {
  if (col.type === 'sno') return '';
  const v = escAttr(row[col.key]);
  const span = (col.type === 'textarea') ? ' span-2' : '';
  const onchange = `updateCell('${key}','${id}','${col.key}',this.value,this)`;
  let input;
  if (col.type === 'readonly') {
    input = `<div class="form-readonly">${moneyText(row[col.key]) || '—'}</div>`;
  } else if (col.type === 'select') {
    input = `<select class="form-select" onchange="${onchange}">${selectOptions(col, fieldValue(row, col.key))}</select>`;
  } else if (col.type === 'number') {
    input = moneyInput('form-input', row[col.key], onchange);
  } else if (col.type === 'date') {
    input = `<input class="form-input" type="date" value="${v}" onchange="${onchange}">`;
  } else if (col.type === 'textarea') {
    input = `<textarea class="form-input" rows="2" onchange="${onchange}">${escHtml(row[col.key])}</textarea>`;
  } else {
    input = `<input class="form-input" type="text" value="${v}" onchange="${onchange}">`;
  }
  // Unique per render even if two rows share an _id; read-only cells have no control to label
  const fid = `cf-${++cardFieldSeq}`;
  const labelled = withId(input, fid);
  const forAttr = labelled !== input ? ` for="${fid}"` : '';
  return `<div class="form-group${span}"><label class="form-label"${forAttr}>${col.label}</label>${labelled}</div>`;
}

function renderSheetCards(c, key, title, rows, schema) {
  const primaryK = PRIMARY_FIELD[key]    || 'source';
  const metaK    = META_FIELD[key]       || 'category';

  const empty = `<div class="row-card empty-state">
    No entries yet — tap <strong>Add Entry</strong> to get started.
  </div>`;

  const cards = rows.map((row, i) => {
    const id      = row._id;
    const primary = row[primaryK] || '—';
    const metaTxt  = (metaK === 'targetSection' ? targetLabel(row[metaK]) : row[metaK]) || '\u00A0';
    const status   = row.status || '';
    const slug     = statusSlug(status);
    const amountTxt = (row.amount !== undefined && row.amount !== '')
      ? fmt(row.amount) : (key === 'lending' && row.balance ? fmt(row.balance) : '—');

    const bodyFields = schema.map(col => renderCardField(col, row, key, id)).join('');

    return `<details class="row-card" data-id="${id}">
      <summary>
        <div class="row-card-num">${i+1}</div>
        <div class="row-card-main">
          <div class="row-card-title">${escHtml(primary)}</div>
          <div class="row-card-meta">${escHtml(metaTxt)}</div>
        </div>
        <div class="row-card-right">
          <div class="row-card-amount">${amountTxt}</div>
          <div class="row-card-status status-${slug}">${escHtml(status || '—')}</div>
        </div>
        <div class="row-card-details">${cardDetailsHtml(key, row)}</div>
      </summary>
      <div class="row-card-body">
        ${bodyFields}
        <div class="row-card-actions">
          <button class="delete-btn-card" onclick="deleteRow('${key}','${id}')">${icon('trash')} Delete entry</button>
        </div>
      </div>
    </details>`;
  }).join('');

  c.innerHTML = `
    <div class="add-entry-center">
      <button class="add-entry-btn" onclick="showAddRow('${key}','${title}')">${icon('plus')} Add Entry</button>
    </div>
    <div class="section-head">${title} · ${rows.length} ${rows.length===1?'entry':'entries'}</div>
    ${sectionFilterHtml(key, title, rows.length)}
    <p id="filterNone" class="filter-none" hidden>No entries match this filter.</p>
    <div class="card-list">${rows.length === 0 ? empty : cards}</div>`;
  if (sectionFilters[key]) applySectionFilter(key, sectionFilters[key]);
}

// Re-render the active sheet on viewport breakpoint changes (rotate / resize)
let _lastIsMobile = isMobileView();
window.addEventListener('resize', () => {
  const now = isMobileView();
  if (now === _lastIsMobile) return;
  _lastIsMobile = now;
  if (currentTab !== 'dashboard') switchTab(currentTab);
});

// ── CELL EDIT / DELETE ────────────────────────────────────────────────────
// Rejects an edit that would make the numbers meaningless; returns the error message or ''
function validateEdit(key, row, field, value) {
  const col = (SCHEMAS[key] || []).find(c => c.key === field);
  if (!col || col.type !== 'number' || String(value ?? '').trim() === '') return '';
  if (!isMoneyText(value)) return 'Please enter a valid number';
  if (toNum(value) < 0) return `${col.label.replace(/\s*\(₹\)/, '')} can't be negative`;
  if (toNum(value) > 0 && toPaise(value) === 0) return `${col.label.replace(/\s*\(₹\)/, '')} is less than ₹0.01`;
  if (toPaise(value) > MAX_AMOUNT * 100) return `${col.label.replace(/\s*\(₹\)/, '')} is too large (max ${fmt(MAX_AMOUNT)})`;
  if (key === 'lending' && (field === 'amount' || field === 'returned')) {
    // compared after rounding to paise, as they are stored (DEFECT-05)
    const amount   = toPaise(field === 'amount'   ? value : row.amount);
    const returned = toPaise(field === 'returned' ? value : row.returned);
    if (returned > amount) return `Returned (${fmt(returned / 100)}) can't be more than Amount (${fmt(amount / 100)})`;
  }
  return '';
}

// Amounts are stored as plain rupee strings rounded to paise ("1,250.555" → "1250.56")
function normalizeValue(key, field, value) {
  const col = (SCHEMAS[key] || []).find(c => c.key === field);
  // round2 parses the typed decimal string exactly (no float step): "1.0049999999999999" → 1.00
  if (col && col.type === 'number' && String(value ?? '').trim() !== '') return String(round2(value));
  return value;
}

function updateCell(key, rowId, field, value, el) {
  const row = data[key].find(r => r._id === rowId);
  if (!row) return;
  const err = validateEdit(key, row, field, value);
  if (err) {
    showToast(err, 'error');
    if (el) el.value = el.dataset.raw ?? row[field] ?? '';   // put the previous value back
    return;
  }
  value = normalizeValue(key, field, value);
  if (el && el.dataset.raw !== undefined) el.dataset.raw = value;
  row[field] = value;
  // the account you just chose (or cleared) replaces one picked in the old duplicate column
  if (field === 'accountUsed' && 'paymentAccount' in row) delete row.paymentAccount;

  if (key === 'lending') {
    row.balance = String(lendBalance(row));
    // Update the rendered balance cell immediately without full re-render (table view)
    const tr = document.querySelector(`tr[data-id="${rowId}"]`);
    if (tr) {
      const schema = SCHEMAS[key] || [];
      const balIdx = schema.findIndex(c => c.key === 'balance');
      const cells  = tr.querySelectorAll('td');
      if (balIdx >= 0 && cells[balIdx]) cells[balIdx].textContent = moneyText(row.balance) || '—';
    }
    // Update balance readonly inside expanded card body, if present
    const cardBalance = document.querySelector(`.row-card[data-id="${rowId}"] .form-readonly`);
    if (cardBalance) cardBalance.textContent = moneyText(row.balance) || '—';
  }

  // Table view: re-tint the status pill to match the new status (presentation only)
  if (field === 'status' && el && el.classList && el.classList.contains('inline-select')) {
    el.className = `inline-select status-${statusSlug(value)}`;
  }

  // Live-update card summary (mobile view) so the collapsed header stays accurate
  const card = document.querySelector(`.row-card[data-id="${rowId}"]`);
  if (card) {
    const primaryK = PRIMARY_FIELD[key], metaK = META_FIELD[key];
    if (field === primaryK) {
      const t = card.querySelector('.row-card-title');
      if (t) t.textContent = value || '—';
    }
    if (field === metaK) {
      const m = card.querySelector('.row-card-meta');
      if (m) m.textContent = (field === 'targetSection' ? targetLabel(value) : value) || '\u00A0';
    }
    if (field === DATE_FIELD[key] || field === PAYMENT_FIELD[key] || field === ACCOUNT_FIELD[key]) {
      const d = card.querySelector('.row-card-details');
      if (d) d.innerHTML = cardDetailsHtml(key, row);
    }
    if (field === 'amount') {
      const a = card.querySelector('.row-card-amount');
      if (a) a.textContent = String(value ?? '').trim() !== '' ? fmt(value) : '—';
    }
    if (field === 'status') {
      const s = card.querySelector('.row-card-status');
      if (s) { s.textContent = value || '—'; s.className = `row-card-status status-${statusSlug(value)}`; }
    }
  }

  markDirty();
}
async function deleteRow(key, rowId) {
  const row = data[key].find(r => r._id === rowId);
  if (!row) return;
  const label = row.source || row.personName || row.name || `Row`;

  // Custom confirm modal — ask about monthly file first
  const confirmed = await showConfirmModal(
    'Delete Row',
    `Delete <strong>${escHtml(label)}</strong> from this month's file?`,
    'danger'
  );
  if (!confirmed) return;

  // Remove from monthly data using _id — safe across DataTables pagination
  const idx = data[key].findIndex(r => r._id === rowId);
  if (idx === -1) return;
  data[key].splice(idx, 1);
  markDirty();

  // Now ask about master.json (skip for nextmonth — never written there)
  if (accessToken && MASTER_FILE_ID && key !== 'nextmonth') {
    const alsoMaster = await showConfirmModal(
      'Also delete from Master?',
      `Do you also want to remove <strong>${escHtml(label)}</strong> from <code>master.json</code>?<span class="muted-note">This will affect all future months created from master.</span>`,
      'danger'
    );
    if (alsoMaster) {
      await syncDeleteToMaster(key, label, row);
    }
  }

  switchTab(currentTab);
}

// Fields that are blanked when a row is copied into master.json
const MASTER_MONTH_ONLY_FIELDS = ['dateReceived','datePaid','dateGiven','dateStart','dateEnd','dueDate','date','amount','returned','balance','_id'];

function syncDeleteToMaster(key, label, deletedRow) { return queueMasterChange(() => syncDeleteToMasterNow(key, label, deletedRow)); }
async function syncDeleteToMasterNow(key, label, deletedRow) {
  try {
    showToast('Syncing deletion to master.json...', 'info');
    const { id: masterFileId, text: masterText } = await downloadMaster();
    const masterData   = JSON.parse(masterText);

    if (!masterData[key]) { showToast('Section not found in master.json', 'error'); return; }

    // Match by source/personName/name — same field used for the label
    const matchKeys = ['source', 'personName', 'name'];
    const matchKey  = matchKeys.find(k => deletedRow[k]);
    const matchVal  = matchKey ? deletedRow[matchKey] : null;

    const masterRows = masterData[key];
    let candidates = matchVal ? masterRows.filter(r => r[matchKey] === matchVal) : [];

    // Several master rows share the name — narrow down on the structural fields
    // master keeps (month-specific fields are blank there, so they can't be compared)
    if (candidates.length > 1) {
      const skip = new Set([...MASTER_MONTH_ONLY_FIELDS, 'sno', 'status', '_carriedFrom', '_carriedFromId']);
      const fields = Object.keys(deletedRow).filter(k => !skip.has(k) && k !== matchKey);
      const exact = candidates.filter(r => fields.every(k => (r[k] ?? '') === (deletedRow[k] ?? '')));
      if (exact.length !== 1) {
        showToast(`${candidates.length} rows named "${label}" in master.json — couldn't tell which one, so none were deleted. Use Edit Master JSON.`, 'error');
        return;
      }
      candidates = exact;
    }

    const idx = candidates.length === 1 ? masterRows.indexOf(candidates[0]) : -1;
    if (idx === -1) {
      showToast(`Could not find "${label}" in master.json — not deleted there`, 'error');
      return;
    }

    masterData[key].splice(idx, 1);
    // Re-number sno
    masterData[key].forEach((r, i) => { if (r.sno !== undefined) r.sno = i + 1; });

    await driveUploadJson(masterFileId, masterData, 'master.json');
    buildSchemasFromData(masterData);
    showToast(`"${label}" deleted from master.json too`, 'success');
  } catch(e) {
    showToast(`master.json was NOT changed — ${e.message} "${label}" is still removed from this month (save to keep that).`, 'error');
    console.error(e);
  }
}
// ── CONFIRM MODAL (replaces browser confirm()) ───────────────────────────
// Returns a Promise<boolean> — resolves true on confirm, false on cancel.
// Only one question is ever pending. Closing the dialog any way other than "Yes"
// (No, tapping outside, Escape, or a newer question) answers it with false — so a
// dismissed "Delete X?" can never be confirmed later by an unrelated Yes (BUG-002).
let confirmResolve = null;
// tone 'danger' styles the Yes button red for destructive choices (presentation only)
function showConfirmModal(title, bodyHtml, tone) {
  if (confirmResolve) answerConfirm(false);
  return new Promise(resolve => {
    confirmResolve = resolve;
    document.getElementById('confirmModalYes').className = `btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`;
    document.getElementById('confirmModalTitle').textContent = title;
    document.getElementById('confirmModalBody').innerHTML   = bodyHtml;
    openModal('confirmModal');
    setTimeout(() => document.getElementById('confirmModalNo')?.focus(), 0);
  });
}
function answerConfirm(result) {
  const resolve = confirmResolve;
  confirmResolve = null;
  closeModal('confirmModal');
  if (resolve) resolve(result);
}

function markDirty() {
  hasChanges = true;
  changeSeq++;
  document.getElementById('syncBar').classList.add('visible');
  // Re-render dashboard immediately if it's the current tab so totals stay live
  if (currentTab === 'dashboard') {
    renderDashboard(document.getElementById('content'));
  }
}

// Called after any tab switch to dashboard — always reads live data[]
// (No caching — data[] is the single source of truth)
async function discardChanges() {
  const ok = await showConfirmModal('Discard Changes?', 'All unsaved changes will be lost. This cannot be undone.', 'danger');
  if (!ok) return;
  loadSeq++;   // abandon any load / carry-over still running on the edited data
  hasChanges=false; document.getElementById('syncBar').classList.remove('visible');
  // Drop the edited rows and unlink the file BEFORE reloading: if the reload fails or is
  // slow, nothing discarded can still be on screen or reach Drive through a later Save
  const hadFile = !!currentFileId;
  currentFileId = null; currentFileModified = null; currentFileRev = null;
  resetData(); setFileStatus(false); switchTab(currentTab);
  if (hadFile) loadOrCreateCurrentMonth();
}

// ── ADD ROW ───────────────────────────────────────────────────────────────
function showAddRow(key, title) {
  // Rows added before a month file is loaded would be dropped on load (BUG-005)
  if (!currentFileId) { showToast('Load this month\'s file first','error'); switchTab(currentTab); return; }
  addRowContext = key;
  document.getElementById('addRowTitle').textContent = 'Add '+title;
  const schema = (SCHEMAS[key] || []).filter(c => c.type !== 'sno' && c.type !== 'readonly');
  const requiredKeys = ['source','personName','name','amount'];
  document.getElementById('addRowForm').innerHTML = '<div class="form-grid">' +
    schema.map(col => {
      const isRequired = requiredKeys.includes(col.key);
      const reqMark = isRequired ? ' <span class="req" aria-hidden="true">*</span>' : '';
      const req = isRequired ? ' required aria-required="true"' : '';
      let input = '';
      if      (col.type==='select')   {
        // Pre-select sensible defaults for the Next Month tab
        let preset = '';
        if (key === 'nextmonth' && col.key === 'status')        preset = 'Staged';
        if (key === 'nextmonth' && col.key === 'targetSection') preset = 'Variable';
        input = `<select class="form-select" name="${col.key}"><option value="">Select...</option>${optionsHtml(col, colOpts(col), o=>`<option value="${escAttr(o)}"${o===preset?' selected':''}>${escHtml(col.key === 'targetSection' ? targetLabel(o) : o)}</option>`)}</select>`;
      }
      else if (col.type==='date')     input = `<input type="date" class="form-input" name="${col.key}">`;
      else if (col.type==='number')   input = `<input type="text" inputmode="decimal" class="form-input" name="${col.key}" placeholder="0.00" autocomplete="off"${req}>`;
      else if (col.type==='textarea') input = `<textarea class="form-input" name="${col.key}" rows="2" placeholder="${col.label}"></textarea>`;
      else                            input = `<input type="text" class="form-input" name="${col.key}" placeholder="${col.label}"${req}>`;
      input = withId(input, `add-${col.key}`);
      return `<div class="form-group"><label class="form-label" for="add-${col.key}">${col.label}${reqMark}</label>${input}</div>`;
    }).join('') + '</div><p id="addRowError" class="form-error" role="alert" hidden></p><p class="form-req-note"><span class="req">*</span> Required</p>';
  openModal('addRowModal');
}
async function submitAddRow() {
  if (!document.getElementById('addRowModal').classList.contains('open') || !currentFileId) return;  // double tap
  const key=addRowContext, schema=SCHEMAS[key]||[], form=document.getElementById('addRowForm');

  // ── Validation ────────────────────────────────────────────────────────
  // an invalid field is marked for assistive technology too, and the message stays on screen
  // under the form after the toast has gone (CERT-UX-9)
  const errBox = document.getElementById('addRowError');
  form.querySelectorAll('.form-input,.form-select').forEach(el => {
    el.classList.remove('input-error'); el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
  if (errBox) { errBox.textContent = ''; errBox.hidden = true; }
  const flag = (el, msg) => {
    el.classList.add('input-error'); el.setAttribute('aria-invalid', 'true');
    if (msg && errBox) { el.setAttribute('aria-describedby', 'addRowError'); errBox.textContent = msg; errBox.hidden = false; }
  };

  let hasError = false;

  const nameField = form.querySelector('[name="source"],[name="personName"],[name="name"]');
  if (nameField && !nameField.value.trim()) {
    flag(nameField, 'Please enter a name / source');
    nameField.focus();
    showToast('Please enter a name / source', 'error');
    hasError = true;
  }

  const amountField = form.querySelector('[name="amount"]');
  if (amountField && toPaise(amountField.value) <= 0) {   // "0.001" would be stored as 0
    flag(amountField, hasError ? '' : 'Amount must be greater than 0');
    if (!hasError) { amountField.focus(); showToast('Amount must be greater than 0', 'error'); }
    hasError = true;
  }

  if (!hasError) {
    const draft = {};
    form.querySelectorAll('[name]').forEach(el => draft[el.name] = el.value);
    for (const col of schema) {
      const err = col.type === 'number' ? validateEdit(key, draft, col.key, draft[col.key]) : '';
      if (err) {
        const el = form.querySelector('[name="' + col.key + '"]');
        if (el) { flag(el, err); el.focus(); }
        showToast(err, 'error');
        hasError = true;
        break;
      }
    }
  }

  if (hasError) return;
  // ─────────────────────────────────────────────────────────────────────

  const row = { _id: key + '_' + Date.now() };
  schema.forEach(col => {
    if (col.type === 'sno')      { row.sno = (data[key]||[]).length + 1; return; }
    if (col.type === 'readonly') return;
    const el = form.querySelector('[name="' + col.key + '"]');
    row[col.key] = normalizeValue(key, col.key, el ? el.value : '');
  });
  if (key === 'lending') row.balance = String(lendBalance(row));

  if (!data[key]) data[key] = [];
  data[key].push(row);

  closeModal('addRowModal');
  markDirty();

  // Switch to the section tab so user sees new row immediately (a filter could hide it)
  sectionFilters[key] = '';
  switchTab(key);

  // Ask if user wants to add to master.json too (skip for nextmonth — transient by design)
  if (accessToken && MASTER_FILE_ID && key !== 'nextmonth') {
    const label = row.source || row.personName || row.name || 'new row';
    const alsoMaster = await showConfirmModal(
      'Also add to Master?',
      `Add <strong>${escHtml(label)}</strong> to <code>master.json</code> as well?<span class="muted-note">It will then appear in all future months created from master.</span>`
    );
    if (alsoMaster) {
      await syncAddToMaster(key, row);
    }
  }

  // Final re-render of section tab to ensure DataTables is stable
  switchTab(key);
}

function syncAddToMaster(key, newRow) { return queueMasterChange(() => syncAddToMasterNow(key, newRow)); }
async function syncAddToMasterNow(key, newRow) {
  try {
    showToast('Syncing new row to master.json...', 'info');
    const { id: masterFileId, text: masterText } = await downloadMaster();
    const masterData   = JSON.parse(masterText);

    if (!masterData[key]) masterData[key] = [];

    // Strip month-specific fields (dates, amounts) — keep structural fields only
    const masterRow = {};
    Object.keys(newRow).forEach(k => {
      masterRow[k] = MASTER_MONTH_ONLY_FIELDS.includes(k) ? '' : newRow[k];
    });
    masterRow.sno = masterData[key].length + 1;
    masterRow.status = key === 'lending' ? '' : 'Pending'; // reset in master ('Pending' isn't a lending status)

    masterData[key].push(masterRow);

    await driveUploadJson(masterFileId, masterData, 'master.json');
    buildSchemasFromData(masterData);
    const label = newRow.source || newRow.personName || newRow.name || 'row';
    showToast(`"${label}" added to master.json too`, 'success');
  } catch(e) {
    showToast(`master.json was NOT changed — ${e.message} The row is still added to this month (save to keep it).`, 'error');
    console.error(e);
  }
}

// ══ V2 ANALYTICS: trends · budget vs actual · savings goals · insights ═══════════════════
// Everything here is computed from the user's own month files with fixed, documented rules
// (docs/engineering/V2_ANALYTICS_SPEC.md). No predictions, no external services.
// Budgets and goals live in their own Drive file (PLAN_FILE) so month files and master.json keep
// their format: an older version of the app open elsewhere can't drop them.
const PLAN_FILE = 'Salary_Tracker_Plan.json';
const SECTION_LABELS = { fixed:'Fixed', semifixed:'Bills & Utilities', variable:'Variable', unexpected:'Unexpected' };
function emptyPlan() { return { _schema: 1, budgets: { sections: {}, categories: [] }, goals: [], accounts: [] }; }
let plan = emptyPlan();
let planFile = null;            // { id, rev, modified } of PLAN_FILE, null while it doesn't exist
let planState = 'idle';         // idle | loading | ready | error
let planError = '';
let planFolder = null;          // folder the plan was loaded from (a Settings change reloads it)
let planLoadSeq = 0;            // only the newest load may set the plan; bumped by sign-out too
let planEpoch = 0;              // bumped on sign-out: a write finishing later must not restore old state
let planGen = 0;                // bumped whenever a plan is read from Drive (editors compare it)
let planEditGen = -1;           // planGen when the open budget/goal editor was filled
// Sign-out: nothing of one account's plan or history may be shown to the next account
function resetPlanState() {
  planLoadSeq++; planEpoch++; historySeq++;
  plan = emptyPlan(); planFile = null; planState = 'idle'; planError = ''; planFolder = null; planEditGen = -1;
  history = { key: '', state: 'idle', months: [], error: '' };
  historyCache.clear();
}

// '' when obj is a usable plan, otherwise what's wrong. Unknown keys are kept as they are.
function planShapeError(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return 'top level must be a JSON object';
  const b = obj.budgets ?? {};
  if (typeof b !== 'object' || Array.isArray(b)) return '"budgets" must be an object';
  if (b.sections != null && (typeof b.sections !== 'object' || Array.isArray(b.sections))) return '"budgets.sections" must be an object';
  if (b.categories != null && (!Array.isArray(b.categories) || b.categories.some(c => !c || typeof c !== 'object' || typeof c.name !== 'string'))) return '"budgets.categories" must be a list of { name, limit }';
  if (obj.goals != null && (!Array.isArray(obj.goals) || obj.goals.some(g => !g || typeof g !== 'object' || typeof g.name !== 'string'))) return '"goals" must be a list of { name, target, … }';
  if (obj.accounts != null && (!Array.isArray(obj.accounts) || obj.accounts.some(a => !a || typeof a !== 'object' || typeof a.name !== 'string'
      || (a.archived != null && typeof a.archived !== 'boolean')
      || (a.id != null && typeof a.id !== 'string')
      || (a.aliases != null && (!Array.isArray(a.aliases) || a.aliases.some(x => typeof x !== 'string')))
      || (a.modes != null && (!Array.isArray(a.modes) || a.modes.some(x => typeof x !== 'string')))))) return '"accounts" must be a list of { name, kind, archived?, aliases?, modes? }';
  return '';
}
function normalisePlan(obj) {
  const b = obj.budgets || {};
  obj = Object.fromEntries(Object.entries(obj).filter(([k]) => !UNSAFE_KEYS.includes(k)));
  return { ...obj, _schema: obj._schema || 1,
    budgets: { ...b, sections: { ...(b.sections || {}) }, categories: [...(b.categories || [])] },
    goals: goalsWithIds(obj.goals || []),
    accounts: (obj.accounts || []).map(a => ({ ...a, ...(a.aliases ? { aliases: [...a.aliases] } : {}), ...(a.modes ? { modes: [...a.modes] } : {}) })) };
}
// Every goal needs an id that is unique and the same on every read (editors find goals by id).
// Goals added by hand get one from their name, so a re-read gives the same id; duplicates get a suffix.
function goalsWithIds(goals) {
  const valid = g => typeof g.id === 'string' && /^[\w-]{1,64}$/.test(g.id);
  // saved ids are claimed first (first holder keeps it), so a goal added by hand above a saved
  // one can never take that saved goal's id
  const owner = new Map();
  goals.forEach((g, i) => { if (valid(g) && !owner.has(g.id)) owner.set(g.id, i); });
  const seen = new Set(owner.keys());
  return goals.map((g, i) => {
    if (valid(g) && owner.get(g.id) === i) return { ...g };
    const base = valid(g) ? g.id
      : 'g_n_' + (String(g.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'goal');
    const stem = base.slice(0, 56);
    let id = base;
    for (let k = 2; seen.has(id); k++) id = stem + '_d' + k;   // stays a valid id, so the next read keeps it
    seen.add(id);
    return { ...g, id };
  });
}
function planQuery() {
  let q = `name='${PLAN_FILE}' and trashed=false and mimeType='application/json'`;
  if (DEST_FOLDER_ID) q += ` and '${qStr(DEST_FOLDER_ID)}' in parents`;
  return q;
}
// Read-only. A missing plan file is normal (nothing planned yet) — it is NOT created here.
async function loadPlan(force = false) {
  if (planState === 'loading' && !force) return;
  const my = ++planLoadSeq;
  planState = 'loading'; planError = '';
  const folder = DEST_FOLDER_ID;
  try {
    const files = newestFirst(await driveList(planQuery()));   // duplicates: always the same, newest copy (audit A-8)
    if (my !== planLoadSeq) return;
    if (files.length > 1) warnDuplicateFiles(PLAN_FILE, files.length);
    if (files.length === 0) { plan = emptyPlan(); planFile = null; planGen++; }
    else {
      const id = files[0].id;
      const meta = await driveGetFileMeta(id, PLAN_FILE);          // version before content
      let obj;
      try { obj = JSON.parse(await driveDownloadText(id, PLAN_FILE)); } catch (e) { if (e instanceof SyntaxError) throw new Error(`${PLAN_FILE} is not valid JSON — fix or remove it in Drive`); throw e; }
      if (my !== planLoadSeq) return;
      const problem = planShapeError(obj);
      if (problem) throw new Error(`${PLAN_FILE} is not usable: ${problem}`);
      plan = normalisePlan(obj); planFile = { id, rev: revOf(meta), modified: meta.modifiedTime || null }; planGen++;
    }
    planFolder = folder; planState = 'ready';
  } catch (e) {
    if (my !== planLoadSeq) return;
    planState = 'error'; planError = e.message;
  }
  if (currentTab === 'insights' || currentTab === 'accounts') switchTab(currentTab);
}
// Writes go one at a time, are never retried, and never replace a plan saved elsewhere since we read it
let planQueue = Promise.resolve();
function savePlan(next) {
  // what this change was made against: if the plan is re-read, saved by an earlier queued write,
  // or the user signs out before this write runs, it is refused (never written over newer data
  // and never into another account's Drive)
  const base = { gen: planGen, epoch: planEpoch, loading: planState === 'loading' };
  const run = planQueue.then(() => savePlanNow(next, base));
  planQueue = run.catch(() => {});
  return run;
}
async function savePlanNow(next, base) {
  const body = { ...next, _schema: 1, _saved: new Date().toISOString() };
  const gone = () => {
    if (base.epoch !== planEpoch) throw new Error('Signed out');
    if (base.loading || base.gen !== planGen || planState === 'loading')
      throw new Error('Your plan changed while this change was waiting (another save or a reload). Check the latest version and make your change again.');
  };
  gone();
  if (planFile) {
    const remote = await driveGetFileMeta(planFile.id, PLAN_FILE);
    gone();
    if (fileChangedSince(remote, planFile.rev, planFile.modified)) {
      loadPlan(true);
      throw new Error('Your plan was changed on another device. The latest version is being loaded — please make your change again.');
    }
    const res = await driveUploadJson(planFile.id, body, PLAN_FILE);
    if (base.epoch !== planEpoch) return;   // signed out meanwhile: the write is done, keep nothing
    planFile = { id: planFile.id, rev: revOf(res), modified: res.modifiedTime || null };
  } else {
    // Another device may have created it since we looked — never make a second one
    const existing = await driveList(planQuery());
    gone();
    if (existing.length) {
      loadPlan(true);
      throw new Error('A plan was created on another device. It is being loaded — please make your change again.');
    }
    const res = await driveCreateJson(PLAN_FILE, body, DEST_FOLDER_ID);
    if (base.epoch !== planEpoch) return;
    planFile = { id: res.id, rev: revOf(res), modified: res.modifiedTime || null };
  }
  plan = normalisePlan(body); planGen++;   // a write queued behind this one was made against the old plan
}

// ── Account-wise expense totals (V2-20) ──
// Each expense row (Fixed, Semi Fixed, Variable, Unexpected) names the account that paid it (see rowAccount).
// An account's total is the sum of the eligible expense rows assigned to it across those four
// tables, under the Dashboard's own rules: Paid = spent; Pending + Delayed = still to pay; any
// other status is not an expense (exactly like computeTotals). Rows with no account are
// "Unassigned". A row marked "Card Bill / Transfer To" pays off another account (e.g. the SBI CC
// bill paid from SBI Savings): it is listed separately and NOT added to any account's spending,
// so card purchases are not counted twice. Nothing is stored: totals are derived from the rows
// every time, so edits, account changes and deletes are reflected immediately.
const ACCOUNT_KINDS = ['Bank account', 'Cash / wallet', 'Credit card', 'Other'];   // A→Z, Other last
function accountKey(v) { return String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase(); }
// Your account list may rename and archive accounts without touching any month file: a renamed
// account keeps its earlier names in `aliases`, so rows saved under an old name still count
// towards it; an archived account is hidden from the dropdowns but its history stays intact.
// Returns the listed account a name (or earlier name) belongs to, or null.
function accountResolver(list = plan.accounts || []) {
  const m = new Map();
  // current names first: an earlier name never takes over another account's current name (CERT-REC-2)
  list.forEach(a => { const k = accountKey(a.name); if (k && !m.has(k)) m.set(k, a); });
  list.forEach(a => (a.aliases || []).forEach(n => { const k = accountKey(n); if (k && !m.has(k)) m.set(k, a); }));
  return name => m.get(accountKey(name)) || null;
}
// Which account paid an expense row — one source of truth, decided here and nowhere else:
//   1. an account picked in the short-lived duplicate "Payment Account" column (V2-20/21, now
//      removed) — it was chosen for this tab, so it wins over an older Account Used on the same
//      row, and the Account Used cell shows it; the file is unchanged until you edit that row;
//   2. else the row's own "Account Used" (the column every expense table has);
//   3. else its Payment Mode, only if YOU linked that exact mode to an account in Manage accounts
//      (e.g. "RBL Credit Card" → RBL CC). Generic methods (Cash, UPI, NEFT, Auto Debit…) say how
//      you paid, not from which account, and are never linked;
//   4. else Unassigned.
const ACCOUNT_FIELDS = ['accountUsed', 'transferTo'];
const GENERIC_MODES = new Set(['cash', 'upi', 'net banking', 'netbanking', 'neft', 'imps', 'rtgs', 'cheque', 'check', 'demand draft', 'dd',
  'auto debit', 'autodebit', 'emi', 'bank transfer', 'online', 'standing instruction', 'nach', 'ecs', 'wallet', 'card', 'credit card', 'debit card']);
function isGenericMode(m) {
  const k = accountKey(m);
  if (!k || GENERIC_MODES.has(k)) return true;
  if (/\b(credit|debit) card\b/.test(k)) return false;          // "Amazon Pay ICICI Credit Card" names a card
  return /^upi\b/.test(k) || /\b(phonepe|phone pe|google pay|gpay|paytm|bhim|amazon pay|cred)\b/.test(k);
}
function accountUsedOf(row) { return String(row.paymentAccount ?? '').trim() || String(row.accountUsed ?? '').trim(); }
// what an account cell shows = what counts: an account picked in the old column, else Account Used
function fieldValue(row, key) { return key === 'accountUsed' && String(row.paymentAccount ?? '').trim() !== '' ? row.paymentAccount : row[key]; }
// → { name, via: 'account' | 'mode' | '' , mode } — name '' = Unassigned
function rowAccount(row, modeLinks) {
  const own = accountUsedOf(row);
  if (own) return { name: own, via: 'account', mode: '' };
  const mode = String(row.paymentMode ?? '').trim();
  const linked = !isGenericMode(mode) && modeLinks.get(accountKey(mode));
  return linked ? { name: linked.name, via: 'mode', mode } : { name: '', via: '', mode };
}
function modeLinkMap(list = plan.accounts || []) {
  const m = new Map();
  list.forEach(a => (a.modes || []).forEach(x => { const k = accountKey(x); if (k && !isGenericMode(x) && !m.has(k)) m.set(k, a); }));
  return m;
}
// Account names for the dropdowns: your active accounts first, then names already used in this
// month's expenses (so an older or hand-typed name is never lost from the list), then defaults
let accountOptsMemo = null;   // set while one sheet renders: the list is the same for every cell (CERT-ARCH-3)
function accountOptionList(extra = []) {
  const memoKey = extra.join('\u0000');
  if (accountOptsMemo && accountOptsMemo.has(memoKey)) return accountOptsMemo.get(memoKey).slice();
  const out = buildAccountOptionList(extra);
  if (accountOptsMemo) accountOptsMemo.set(memoKey, out.slice());
  return out;
}
function buildAccountOptionList(extra) {
  const seen = new Set(), out = [];
  const list = plan.accounts || [], resolve = accountResolver(list);
  const add = n => { const v = String(n ?? '').trim(), k = accountKey(v); if (k && !seen.has(k)) { seen.add(k); out.push(v); } };
  list.filter(a => !a.archived).forEach(a => add(a.name));
  // earlier names of renamed accounts and archived accounts are left out — a row that still
  // uses one shows it as its own labelled option
  const addUnlisted = n => { if (!resolve(n)) add(n); };
  [...EXPENSE_SECTIONS, 'nextmonth'].forEach(k => (data[k] || []).forEach(r => { addUnlisted(accountUsedOf(r)); addUnlisted(r.transferTo); }));
  extra.forEach(addUnlisted);
  const mine = new Set(list.filter(a => !a.archived).map(a => accountKey(a.name)));
  // your accounts A→Z, then the rest A→Z (by name, not position: two names may share a key)
  return [...alphaSort(out.filter(v => mine.has(accountKey(v)))), ...alphaSort(out.filter(v => !mine.has(accountKey(v))))];
}
// <option>s for a dropdown; account dropdowns put your accounts in their own group first
function optionsHtml(col, opts, optHtml) {
  if (!ACCOUNT_FIELDS.includes(col.key)) return opts.map(optHtml).join('');
  const mine = new Set((plan.accounts || []).filter(a => !a.archived).map(a => accountKey(a.name)));
  const own = opts.filter(o => mine.has(accountKey(o))), rest = opts.filter(o => !mine.has(accountKey(o)));
  if (!own.length) return opts.map(optHtml).join('');
  return `<optgroup label="Your accounts">${own.map(optHtml).join('')}</optgroup>`
    + (rest.length ? `<optgroup label="Other banks &amp; cards">${rest.map(optHtml).join('')}</optgroup>` : '');
}
function colOpts(col) {
  return ACCOUNT_FIELDS.includes(col.key) ? accountOptionList(col.opts || []) : (col.opts || []);
}
function accountTotals(d = data, list = plan.accounts || []) {
  const groups = new Map(), resolve = accountResolver(list), links = modeLinkMap(list);
  const group = name => {
    const a = resolve(name), k = a ? accountKey(a.name) : accountKey(name);   // earlier names → renamed account
    if (!groups.has(k)) {
      groups.set(k, { key: k, name: k ? (a ? a.name : String(name).trim()) : 'Unassigned', kind: a ? (a.kind || '') : '',
        listed: !!a, archived: !!(a && a.archived), unassigned: !k, paidP: 0, openP: 0, receivedP: 0, count: 0, rows: [], modes: new Map() });
    }
    return groups.get(k);
  };
  list.filter(a => !a.archived).forEach(a => group(a.name));   // active accounts show even at ₹0
  const transfers = { paidP: 0, openP: 0, rows: [] };
  let paidP = 0, openP = 0;
  EXPENSE_SECTIONS.forEach(section => (d[section] || []).forEach(row => {
    const paid = sameText(row.status, 'Paid');
    if (!paid && !sameText(row.status, 'Pending') && !sameText(row.status, 'Delayed')) return;
    const p = toPaise(row.amount);
    if (paid) paidP += p; else openP += p;
    const acc = rowAccount(row, links);
    const entry = { section, row, p, paid, account: acc.name, via: acc.via };
    if (accountKey(row.transferTo)) {               // a card bill / own transfer: not spending
      if (paid) { transfers.paidP += p; group(row.transferTo).receivedP += p; } else transfers.openP += p;
      transfers.rows.push(entry);
      return;
    }
    const g = group(acc.name);
    if (paid) g.paidP += p; else g.openP += p;
    g.count++; g.rows.push(entry);
    if (g.unassigned && acc.mode && !isGenericMode(acc.mode)) {   // a specific card/bank you could link
      const mk = accountKey(acc.mode), m = g.modes.get(mk) || { mode: acc.mode, count: 0, p: 0 };
      m.count++; m.p += p; g.modes.set(mk, m);
    }
  }));
  const accounts = [...groups.values()]
    .filter(g => (!g.unassigned && !g.archived) || g.count > 0 || g.receivedP > 0)
    .sort((a, b) => (a.unassigned - b.unassigned) || (b.paidP - a.paidP) || (b.openP - a.openP) || a.name.localeCompare(b.name));
  return { accounts, transfers, paidP, openP };
}
// Paid per month for the trend table, kept in a form your account list is applied to later (so
// renaming, archiving or linking a Payment Mode also updates earlier months without re-reading
// Drive): own accounts by name; rows with no account by Payment Mode.
function accountMonthSummary(d) {
  // null-prototype maps: an account named "constructor" or "__proto__" is just a name (CERT-SEC-1)
  const out = { byName: Object.create(null), byMode: Object.create(null), unassignedP: 0, transfersP: 0, paidP: 0 };
  EXPENSE_SECTIONS.forEach(section => (d[section] || []).forEach(row => {
    if (!sameText(row.status, 'Paid')) return;
    const p = toPaise(row.amount);
    out.paidP += p;
    if (accountKey(row.transferTo)) { out.transfersP += p; return; }
    const own = accountUsedOf(row), mode = String(row.paymentMode ?? '').trim();
    if (own) out.byName[own] = (out.byName[own] || 0) + p;
    else if (mode && !isGenericMode(mode)) out.byMode[mode] = (out.byMode[mode] || 0) + p;
    else out.unassignedP += p;
  }));
  return out;
}
// → { byKey, names } for one month under the current account list
function resolveMonthSummary(s, list = plan.accounts || []) {
  const resolve = accountResolver(list), links = modeLinkMap(list), byKey = Object.create(null), names = Object.create(null);
  const add = (name, p) => {
    const a = name ? resolve(name) : null, k = a ? accountKey(a.name) : accountKey(name);
    byKey[k] = (byKey[k] || 0) + p;
    // a typed account called "Unassigned" must not look like the real Unassigned row (CERT-REC-1)
    const typed = k === 'unassigned' && !a ? `“${String(name).trim()}” (not in your list)` : null;
    if (!(k in names)) names[k] = k ? (a ? a.name : typed || String(name).trim()) : 'Unassigned';
  };
  Object.entries(s.byName).forEach(([n, p]) => add(n, p));
  Object.entries(s.byMode).forEach(([m, p]) => { const a = links.get(accountKey(m)); add(a ? a.name : '', p); });
  if (s.unassignedP) add('', s.unassignedP);
  return { byKey, names };
}

// ── Budget vs actual (V2-01…V2-04) ──
// spent = Paid amounts; committed = Paid + Pending + Delayed (what the month will cost if all is paid)
// state: over (spent > limit) · near (committed > limit, or spent ≥ 80% of limit) · within
function budgetState(limitP, spentP, committedP) {
  if (spentP > limitP) return 'over';
  if (committedP > limitP || spentP * 100 >= limitP * 80) return 'near';
  return 'within';
}
function budgetRows(d = data, p = plan) {
  const rows = [];
  const add = (kind, key, label, limitP, spentP, committedP) => {
    if (!(limitP > 0)) return;
    rows.push({ kind, key, label, limit: limitP / 100, spent: spentP / 100, committed: committedP / 100,
      remaining: (limitP - spentP) / 100, pct: spentP / limitP * 100, q: [spentP, limitP], state: budgetState(limitP, spentP, committedP) });
  };
  const isOpen = r => ['Paid', 'Pending', 'Delayed'].some(s => sameText(r.status, s));
  EXPENSE_SECTIONS.forEach(k => {
    const rowsK = d[k] || [];
    const spent = rowsK.filter(r => sameText(r.status, 'Paid')).reduce((s, r) => s + toPaise(r.amount), 0);
    const committed = rowsK.filter(isOpen).reduce((s, r) => s + toPaise(r.amount), 0);
    add('section', k, SECTION_LABELS[k], toPaise(p.budgets.sections[k]), spent, committed);
  });
  (p.budgets.categories || []).forEach(c => {
    const name = String(c.name || '').trim();
    if (!name) return;
    const catOf = r => String(r.category ?? '').trim() || 'Uncategorized';   // as on the dashboard (CERT-FIN-4)
    const all = EXPENSE_SECTIONS.flatMap(k => (d[k] || []).filter(r => sameText(catOf(r), name)));
    const spent = all.filter(r => sameText(r.status, 'Paid')).reduce((s, r) => s + toPaise(r.amount), 0);
    const committed = all.filter(isOpen).reduce((s, r) => s + toPaise(r.amount), 0);
    add('category', name.toLowerCase(), name, toPaise(c.limit), spent, committed);
  });
  return rows;
}

// ── Savings goals (V2-05…V2-08) ──
// monthsLeft counts the current month and the target month (target this month → 1).
// perMonth = remaining ÷ monthsLeft, rounded UP to the paisa so that perMonth × monthsLeft ≥ remaining.
// status: complete · overdue (target month passed) · on-track / behind (planned monthly ≥ / < perMonth) · no-plan
function goalStatus(g, cur = currentMonth) {
  const target = toPaise(g.target), saved = Math.max(0, toPaise(g.saved));
  const remaining = Math.max(0, target - saved);
  const pct = target > 0 ? saved / target * 100 : null;
  const q = target > 0 ? [saved, target] : null;
  const m = /^(\d{4})-(0[1-9]|1[0-2])/.exec(String(g.targetDate || ''));   // a month outside 01–12 counts as no date
  const monthsLeft = m ? (Number(m[1]) - cur.year) * 12 + (Number(m[2]) - 1 - cur.month) + 1 : null;
  let perMonth = null, state;
  if (target > 0 && remaining === 0) state = 'complete';
  else if (monthsLeft !== null && monthsLeft < 1) state = 'overdue';
  else {
    if (monthsLeft !== null) perMonth = Math.ceil(remaining / monthsLeft) / 100;
    const planned = String(g.monthly ?? '').trim() === '' ? null : toPaise(g.monthly);
    state = perMonth === null || planned === null ? 'no-plan' : (planned >= Math.round(perMonth * 100) ? 'on-track' : 'behind');
  }
  return { target: target / 100, saved: saved / 100, remaining: remaining / 100, pct, q, monthsLeft, perMonth, state };
}

// ── Trends (V2-09): totals per month from the month files, read-only ──
let history = { key: '', state: 'idle', months: [], error: '' };   // months: [{ label, short, year, month, totals, live }]
function historyKey() { return `${DEST_FOLDER_ID}|${currentMonth.year}-${currentMonth.month}`; }
function monthFileInfo(name) {
  const m = /^([A-Za-z]+)-(\d{4})_Salary_Tracker\.json$/.exec(name);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1]);
  return month < 0 ? null : { month, year: Number(m[2]) };
}
async function driveListAll(q) {
  await ensureFreshToken();
  const out = []; let pageToken = '';
  for (let page = 0; page < 5; page++) {           // ≤ 500 files: far more than 12 months need
    const p = new URLSearchParams({ q, fields: 'nextPageToken,files(id,name,modifiedTime)', pageSize: '100' });
    if (pageToken) p.set('pageToken', pageToken);
    const r = await driveFetch('https://www.googleapis.com/drive/v3/files?' + p);
    if (!r.ok) throw new Error('List failed: ' + r.status);
    const j = await r.json();
    out.push(...(j.files || []));
    if (!j.nextPageToken) break;
    pageToken = j.nextPageToken;
  }
  return out;
}
let historySeq = 0;
const historyCache = new Map();   // file id + modifiedTime → totals (re-read only when the file changed)
async function loadHistory(force = false) {
  const key = historyKey();
  if (!force && history.key === key && (history.state === 'ready' || history.state === 'loading')) return;
  history = { key, state: 'loading', months: [], error: '' };
  // only the newest load may write results; sign-out (resetPlanState) also makes this one stale
  const my = ++historySeq;
  const stale = () => my !== historySeq || history.key !== key;
  try {
    const want = [];
    for (let i = 11; i >= 1; i--) {
      const idx = currentMonth.year * 12 + currentMonth.month - i;
      want.push({ year: Math.floor(idx / 12), month: idx % 12 });
    }
    // Exact names, not "name contains": Drive's contains is prefix matching on name terms, so a
    // suffix like "_Salary_Tracker.json" would not reliably match (security/correctness review SEC-V2-02)
    let q = `(${want.map(w => `name='${MONTHS[w.month]}-${w.year}_Salary_Tracker.json'`).join(' or ')}) and trashed=false and mimeType='application/json'`;
    if (DEST_FOLDER_ID) q += ` and '${qStr(DEST_FOLDER_ID)}' in parents`;
    const files = newestFirst(await driveListAll(q));   // a duplicated month: the same copy as the month view uses
    if (stale()) return;
    const byMonth = new Map();
    files.forEach(f => { const info = monthFileInfo(f.name); if (info && !byMonth.has(`${info.year}-${info.month}`)) byMonth.set(`${info.year}-${info.month}`, f); });
    const months = [];
    for (const w of want) {
      const f = byMonth.get(`${w.year}-${w.month}`);
      if (!f) continue;
      const ck = f.id + '|' + (f.modifiedTime || '');
      let totals = historyCache.get(ck);
      if (!totals) {
        const obj = JSON.parse(await driveDownloadText(f.id, f.name));
        if (stale()) return;                                     // signed out / month switched: stop reading
        if (masterShapeError(obj)) continue;                     // an unreadable month is left out, not guessed
        const md = monthDataFrom(obj);
        totals = computeTotals(md);
        totals._accounts = accountMonthSummary(md);
        historyCache.set(ck, totals);
      }
      if (stale()) return;                                       // month switched meanwhile
      months.push({ ...w, label: `${MONTHS[w.month]} ${w.year}`, short: MONTHS[w.month].slice(0, 3), totals, live: false });
    }
    if (stale()) return;
    history = { key, state: 'ready', months, error: '' };
  } catch (e) {
    if (stale()) return;
    history = { key, state: 'error', months: [], error: e.message };
  }
  if (currentTab === 'insights' || currentTab === 'accounts') switchTab(currentTab);
}

// ── Insights (V2-10): fixed rules over this month, the previous month, budgets and history ──
// Thresholds keep noise out: a change is mentioned only when it is large in % AND in rupees.
function buildInsights(t, prev, budgets, past = []) {
  const out = [];
  // thresholds compare whole paise (integers), so an exact 10 % / 25 % / 2-point change is never
  // missed by floating-point error (CERT-FIN-1/2): |a − b| ≥ pct % of |b|
  const changeAtLeast = (a, b, pct) => b !== 0 && Math.abs(paiseOf(a) - paiseOf(b)) * 100 >= Math.abs(paiseOf(b)) * pct;
  const rateDiffAtLeast = (x, y, points) => {   // x, y = [n, d] ratios; |x − y| ≥ points / 100
    const [a, b] = x.map(BigInt), [c, e] = y.map(BigInt);
    const diff = a * e - c * b, abs = diff < 0n ? -diff : diff;
    return abs * 100n >= BigInt(points) * (b * e < 0n ? -(b * e) : b * e);
  };
  const say = (tone, ic, html) => out.push({ tone, icon: ic, html });
  budgets.filter(b => b.state === 'over').forEach(b => say('bad', 'alertCircle',
    `<strong>${escHtml(b.label)}</strong> is over budget by <strong>${fmt(-b.remaining)}</strong> (${pctText(b.q ?? b.pct)} of ${fmt(b.limit)} used).`));
  budgets.filter(b => b.state === 'near').forEach(b => say('warn', 'gauge',
    b.spent > b.limit ? '' : b.committed > b.limit
      ? `<strong>${escHtml(b.label)}</strong> will go over budget if everything pending is paid (${fmt(b.committed)} of ${fmt(b.limit)}).`
      : `<strong>${escHtml(b.label)}</strong> has <strong>${fmt(b.remaining)}</strong> left (${pctText(b.q ?? b.pct)} used).`));
  if (prev) {
    const p = prev.totals, lbl = escHtml(prev.label);
    const dExp = addMoney(t.expPaid, -p.expPaid);
    if (p.expPaid > 0 && Math.abs(dExp) >= 500 && changeAtLeast(t.expPaid, p.expPaid, 10))
      say(dExp > 0 ? 'warn' : 'good', dExp > 0 ? 'trendingUp' : 'trendingDown',
        `Paid expenses so far are <strong>${dExp > 0 ? 'up' : 'down'} ${pctText([Math.abs(paiseOf(dExp)), paiseOf(p.expPaid)])}</strong> (${fmt(Math.abs(dExp))}) compared with ${lbl}.`);
    const rateMoved = (t.q && t.q.savingsRate && p.q && p.q.savingsRate)
      ? rateDiffAtLeast(t.q.savingsRate, p.q.savingsRate, 2) : Math.abs(t.savingsRate - p.savingsRate) >= 2;
    if (t.savingsRate !== null && p.savingsRate !== null && rateMoved)
      say(t.savingsRate > p.savingsRate ? 'good' : 'warn', t.savingsRate > p.savingsRate ? 'trendingUp' : 'trendingDown',
        `Savings rate ${t.savingsRate > p.savingsRate ? 'improved' : 'fell'} from <strong>${pctText(p.q ? p.q.savingsRate : p.savingsRate)}</strong> in ${lbl} to <strong>${pctText(t.q ? t.q.savingsRate : t.savingsRate)}</strong>.`);
    const dInc = addMoney(t.incomePaid, -p.incomePaid);
    if (p.incomePaid > 0 && dInc <= -500)
      say('info', 'arrowDown', `Income received so far is <strong>${fmt(-dInc)}</strong> lower than in ${lbl}.`);
    const prevCat = new Map((p.categories || []).map(c => [c.name.toLowerCase(), c.amount]));
    (t.categories || []).map(c => ({ c, before: prevCat.get(c.name.toLowerCase()) || 0 }))
      .filter(x => x.before > 0 && addMoney(x.c.amount, -x.before) >= 1000 && changeAtLeast(x.c.amount, x.before, 25))
      .sort((a, b) => addMoney(b.c.amount, -b.before) - addMoney(a.c.amount, -a.before)).slice(0, 3)
      .forEach(x => say('warn', 'chartBar', `<strong>${escHtml(x.c.name)}</strong> spending is up ${pctText([paiseOf(addMoney(x.c.amount, -x.before)), paiseOf(x.before)])} (${fmt(addMoney(x.c.amount, -x.before))}) compared with ${lbl}.`));
    const key = r => String(r.source ?? '').trim().toLowerCase();
    LOAN_SECTIONS.forEach(k => {
      const before = new Map((prev.rows?.[k] || []).filter(r => key(r)).map(r => [key(r), r]));
      (data[k] || []).forEach(r => {
        const b = before.get(key(r));
        if (!b || !key(r)) return;
        const a0 = toPaise(b.amount), a1 = toPaise(r.amount);
        if (a0 > 0 && a1 > 0 && a0 !== a1)
          say('info', 'history', `Recurring <strong>${escHtml(r.source)}</strong> (${SECTION_LABELS[k]}) changed from ${fmt(a0 / 100)} to <strong>${fmt(a1 / 100)}</strong>.`);
      });
    });
  }
  const last3 = past.slice(-3);
  if (last3.length === 3) {
    const avgP = Math.round(last3.reduce((s, m) => s + toPaise(m.totals.expPaid), 0) / 3);
    const curP = toPaise(t.expPaid);
    if (avgP > 0 && curP - avgP >= 100000 && (curP - avgP) * 100 >= avgP * 15)
      say('warn', 'trendingUp', `Paid expenses are <strong>${pctText([curP - avgP, avgP])}</strong> above your 3-month average of ${fmt(avgP / 100)}.`);
  }
  return out.filter(x => x.html);
}

// ── Rendering ──
const STATE_TEXT = { within: 'Within budget', near: 'Close to limit', over: 'Over budget',
                     complete: 'Complete', overdue: 'Target date passed', 'on-track': 'On track', behind: 'Behind', 'no-plan': 'No monthly plan' };
function stateChip(state) {
  const ic = { within: 'checkCircle', near: 'gauge', over: 'alertCircle', complete: 'checkCircle', overdue: 'alertCircle', 'on-track': 'checkCircle', behind: 'alertCircle', 'no-plan': 'info' }[state];
  return `<span class="state-chip state-${state}">${icon(ic)} ${STATE_TEXT[state]}</span>`;
}
function trendChartHtml(months) {
  const series = [['incomePaid', 'Income received', 'income'], ['expPaid', 'Expenses paid', 'expense'], ['netSaved', 'Net saved', 'saved']];
  const vals = months.flatMap(m => series.map(([k]) => m.totals[k]));
  const max = Math.max(0, ...vals), min = Math.min(0, ...vals);
  const span = (max - min) || 1;
  const W = 640, H = 220, padL = 8, padB = 22, top = 10;
  const plotH = H - padB - top, zeroY = top + plotH * (max / span);
  const gw = (W - padL) / months.length, bw = Math.min(28, gw / 4.2);
  const bars = months.map((m, i) => series.map(([k, , cls], j) => {
    const v = m.totals[k], h = Math.abs(v) / span * plotH;
    const x = padL + i * gw + gw / 2 - bw * 1.5 + j * bw;
    const y = v >= 0 ? zeroY - h : zeroY;
    return `<rect class="bar bar-${cls}${m.live ? ' is-live' : ''}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.max(h, v ? 1 : 0).toFixed(1)}" rx="2"><title>${escHtml(m.label)}: ${series[j][1]} ${fmt(v)}</title></rect>`;
  }).join('') + `<text class="axis-label" x="${(padL + i * gw + gw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${escHtml(m.short)}${m.live ? '*' : ''}</text>`).join('');
  const summary = months.map(m => `${m.label}: income ${fmt(m.totals.incomePaid)}, expenses ${fmt(m.totals.expPaid)}, saved ${fmt(m.totals.netSaved)}`).join('; ');
  return `<div class="trend-chart">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escAttr('Monthly trend. ' + summary)}">
        <line class="axis-zero" x1="0" x2="${W}" y1="${zeroY.toFixed(1)}" y2="${zeroY.toFixed(1)}"/>${bars}</svg>
      <div class="chart-legend">${series.map(([, label, cls]) => `<span><i class="swatch swatch-${cls}"></i>${label}</span>`).join('')}</div>
    </div>`;
}
function trendTableHtml(months) {
  return `<div class="breakdown-table-wrap"><table class="bd-table trend-table">
    <thead><tr><th>Month</th><th class="num">Income received</th><th class="num">Expenses paid</th><th class="num">Net saved</th><th class="num">Savings rate</th></tr></thead>
    <tbody>${months.map(m => `<tr${m.live ? ' class="is-live"' : ''}><td>${m.label}${m.live ? ' <span class="td-note">(open month' + (hasChanges ? ', unsaved' : '') + ')</span>' : ''}</td>
      <td class="num is-paid">${fmt(m.totals.incomePaid)}</td><td class="num is-alert">${fmt(m.totals.expPaid)}</td>
      <td class="num ${m.totals.netSaved < 0 ? 'is-neg' : ''}">${fmt(m.totals.netSaved)}</td><td class="num">${pctText(m.totals.q ? m.totals.q.savingsRate : m.totals.savingsRate)}</td></tr>`).join('')}</tbody>
  </table></div>`;
}
let trendRange = 6;
function setTrendRange(n) { trendRange = n; switchTab('insights'); }
function renderInsights(c) {
  if (!currentFileId) { c.innerHTML = noFileCardHtml() + `<div class="empty-state">${icon('chartBar')}<p>Open a month to see insights.</p></div>`; return; }
  if (planState === 'idle' || (planState === 'ready' && planFolder !== DEST_FOLDER_ID)) loadPlan();
  if (history.key !== historyKey() || history.state === 'idle') loadHistory();
  const t = computeTotals();
  const live = { year: currentMonth.year, month: currentMonth.month, label: `${MONTHS[currentMonth.month]} ${currentMonth.year}`, short: MONTHS[currentMonth.month].slice(0, 3), totals: t, live: true };
  const past = history.state === 'ready' ? history.months : [];
  const months = [...past, live].slice(-trendRange);
  const loadingNote = (state, err, what) => state === 'loading' ? `<p class="panel-note">${icon('clock')} Reading ${what} from Drive…</p>`
    : state === 'error' ? `<p class="panel-note is-alert">${icon('alertCircle')} Couldn't read ${what}: ${escHtml(err)} <button type="button" class="btn btn-secondary btn-sm" onclick="${what === 'earlier months' ? 'loadHistory(true)' : 'planState=\'idle\';loadPlan()'}">Retry</button></p>` : '';

  const budgets = planState === 'ready' ? budgetRows() : [];
  const prevForInsights = prevMonth ? prevMonth : (past.length && past[past.length - 1].year * 12 + past[past.length - 1].month === currentMonth.year * 12 + currentMonth.month - 1 ? { label: past[past.length - 1].label, totals: past[past.length - 1].totals } : null);
  const insights = buildInsights(t, prevForInsights, budgets, past);

  const insightsHtml = `${sectionHead('lightbulb', 'Insights', 'rules over your own entries — no predictions')}
    <div class="insight-list">${insights.length ? insights.map(i => `<div class="insight insight-${i.tone}">${icon(i.icon)}<p>${i.html}</p></div>`).join('')
      : `<div class="insight insight-info">${icon('info')}<p>Nothing stands out yet${prevForInsights ? '' : ' — insights compare with the previous month once it exists'}.</p></div>`}</div>`;

  const trendHtml = `${sectionHead('chartBar', 'Monthly trend', months.length > 1 ? `${months.length} months` : '')}
    <div class="dash-panel">
      <div class="seg" role="group" aria-label="Trend range">${[6, 12].map(n => `<button type="button" class="seg-btn${trendRange === n ? ' active' : ''}" aria-pressed="${trendRange === n}" onclick="setTrendRange(${n})">${n} months</button>`).join('')}
        <button type="button" class="btn btn-secondary btn-sm trend-refresh" onclick="loadHistory(true)" aria-label="Refresh: re-read earlier months from Drive">${icon('history')} Refresh</button></div>
      ${loadingNote(history.state, history.error, 'earlier months')}
      ${months.length > 1 ? trendChartHtml(months) : `<p class="panel-note">Trends appear once there is more than one month file in your Drive folder.</p>`}
      <details class="trend-details"${months.length > 1 ? '' : ' open'}><summary>Monthly figures</summary>${trendTableHtml(months)}</details>
      <p class="panel-note">* ${MONTHS[currentMonth.month]} is the open month${hasChanges ? ', including unsaved changes' : ''}. Earlier months are read from Drive and never changed here.</p>
    </div>`;

  const budgetHtml = `${sectionHead('gauge', 'Budget vs actual', 'Paid this month against your limits')}
    <div class="dash-panel">
      ${loadingNote(planState, planError, 'your plan')}
      ${budgets.length ? `<div class="budget-list">${budgets.map(b => `
        <div class="budget-row state-${b.state}">
          <div class="budget-top"><span class="budget-name">${escHtml(b.label)}${b.kind === 'category' ? ' <span class="td-note">category</span>' : ''}</span>${stateChip(b.state)}</div>
          <div class="progress-bar" role="progressbar" aria-label="${escAttr(b.label + ' budget used')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(b.pct))}"><div class="progress-fill" style="width:${Math.min(100, b.pct)}%"></div></div>
          <div class="budget-figs"><span>Spent <strong>${fmt(b.spent)}</strong> of ${fmt(b.limit)}</span><span>${b.remaining >= 0 ? 'Left' : 'Over by'} <strong class="${b.remaining < 0 ? 'is-alert' : ''}">${fmt(Math.abs(b.remaining))}</strong> · ${pctText(b.q)}</span></div>
          ${b.committed > b.spent ? `<div class="budget-note">With pending &amp; delayed: ${fmt(b.committed)}</div>` : ''}
        </div>`).join('')}</div>`
        : planState === 'ready' ? `<p class="panel-note">No budgets yet. Set limits for expense sections or categories to compare them with what you actually paid.</p>` : ''}
      ${planState === 'ready' ? `<button type="button" class="btn btn-secondary btn-sm" onclick="openBudgetModal()">${icon('edit')} ${budgets.length ? 'Edit budgets' : 'Set budgets'}</button>` : ''}
    </div>`;

  const goals = planState === 'ready' ? plan.goals : [];
  const goalsHtml = `${sectionHead('target', 'Savings goals')}
    <div class="dash-panel">
      ${goals.length ? `<div class="goal-grid">${goals.map((g, i) => { const s = goalStatus(g); return `
        <div class="goal-card state-${s.state}">
          <div class="budget-top"><span class="budget-name">${escHtml(g.name)}</span>${stateChip(s.state)}</div>
          <div class="goal-amount"><strong>${fmt(s.saved)}</strong> <span>of ${fmt(s.target)}</span></div>
          <div class="progress-bar" role="progressbar" aria-label="${escAttr(g.name + ' progress')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(s.pct || 0))}"><div class="progress-fill" style="width:${Math.min(100, s.pct || 0)}%"></div></div>
          <dl class="goal-facts">
            <div><dt>Progress</dt><dd>${pctText(s.q)}</dd></div>
            <div><dt>Remaining</dt><dd>${fmt(s.remaining)}</dd></div>
            ${g.targetDate ? `<div><dt>Target</dt><dd>${escHtml(fmtGoalDate(g.targetDate))}${s.monthsLeft > 0 ? ` · ${plural(s.monthsLeft, 'month')}` : ''}</dd></div>` : ''}
            ${s.perMonth !== null ? `<div><dt>Needed / month</dt><dd>${fmt(s.perMonth)}</dd></div>` : ''}
            ${String(g.monthly ?? '').trim() !== '' ? `<div><dt>You plan / month</dt><dd>${fmt(toPaise(g.monthly) / 100)}</dd></div>` : ''}
          </dl>
          <button type="button" class="btn btn-secondary btn-sm" onclick="openGoalModal(${i})">${icon('edit')} Update</button>
        </div>`; }).join('')}</div>`
        : planState === 'ready' ? `<p class="panel-note">No goals yet — add one to track a target amount and date.</p>` : ''}
      ${planState === 'ready' ? `<button type="button" class="btn btn-primary btn-sm" onclick="openGoalModal(-1)">${icon('plus')} Add goal</button>` : ''}
    </div>`;

  c.innerHTML = noFileCardHtml() + insightsHtml + `<div class="dash-cols"><div class="dash-col">${trendHtml}</div><div class="dash-col">${budgetHtml}${goalsHtml}</div></div>`
    + `<p class="panel-note plan-note">${icon('info')} Budgets and goals are saved in <code>${PLAN_FILE}</code> in your Drive folder — separate from your month files.</p>`;
}
// ── Accounts tab (V2-20) ──
const SECTION_ORDER_LABELS = { fixed: 'Fixed Expenses', semifixed: 'Bills & Utilities', variable: 'Variable Expenses', unexpected: 'Unexpected Expenses' };
function kindClass(kind) {
  const k = String(kind || '').toLowerCase();
  return k.startsWith('credit') ? 'kind-credit' : k.startsWith('bank') ? 'kind-bank' : k.startsWith('cash') ? 'kind-cash' : 'kind-other';
}
function acctRowDate(r) { return r.date || r.datePaid || (r.dateToPay ? 'due ' + r.dateToPay : ''); }
function acctEntryHtml(e) {
  const r = e.row, st = String(r.status || '');
  const to = accountKey(r.transferTo) ? ` <span class="td-note">→ ${escHtml(String(r.transferTo).trim())}</span>` : '';
  const desc = String(r.description || '').trim();
  const meta = [acctRowDate(r), r.category, String(r.paymentMode || '').trim(), desc.length > 60 ? desc.slice(0, 57) + '…' : desc].filter(Boolean).join(' · ');
  // where the account came from, so every number on this tab can be traced to its row
  const how = e.via === 'mode' ? `<span class="acct-via">${escHtml(e.account)} · linked from Payment Mode</span>`
    : accountKey(r.transferTo) ? `<span class="acct-via">paid from ${escHtml(e.account || 'no account')}</span>` : '';
  return `<li class="acct-entry">
      <span class="acct-entry-main"><span class="acct-entry-name">${escHtml(r.source || r.category || '—')}</span>${to}
        <span class="acct-entry-meta">${escHtml(meta)}</span>${how}</span>
      <span class="acct-entry-side"><span class="acct-status status-${statusSlug(st)}">${escHtml(st)}</span><strong class="num">${fmt(e.p / 100)}</strong></span>
    </li>`;
}
// Unassigned rows whose Payment Mode names a specific card or bank: offer to link it (your choice)
function unassignedModesHtml(g) {
  if (!g.modes.size) return '';
  return `<div class="acct-modes"><p class="panel-note">${icon('info')} These Payment Modes name a specific card or bank. Link each one to its account to count those entries (and earlier months) there:</p>
    <ul>${[...g.modes.values()].map(m => `<li><strong>${escHtml(m.mode)}</strong> — ${m.count} ${m.count === 1 ? 'entry' : 'entries'}, ${fmt(m.p / 100)}</li>`).join('')}</ul>
    ${planState === 'ready' ? `<button type="button" class="btn btn-secondary btn-sm" onclick="openAccountsModal()">${icon('repeat')} Link Payment Modes</button>` : ''}</div>`;
}
function acctSectionsHtml(rows) {
  return EXPENSE_SECTIONS.filter(k => rows.some(e => e.section === k)).map(k => {
    const list = rows.filter(e => e.section === k);
    const paid = list.filter(e => e.paid).reduce((s, e) => s + e.p, 0), open = list.filter(e => !e.paid).reduce((s, e) => s + e.p, 0);
    return `<div class="acct-group">
        <div class="acct-group-head"><span>${SECTION_ORDER_LABELS[k]}</span><span class="num">${fmt(paid / 100)}${open ? ` <span class="td-note">+ ${fmt(open / 100)} to pay</span>` : ''}</span></div>
        <ul class="acct-entries">${list.map(acctEntryHtml).join('')}</ul>
      </div>`;
  }).join('');
}
function renderAccounts(c) {
  if (!currentFileId) { c.innerHTML = noFileCardHtml() + `<div class="empty-state">${icon('wallet')}<p>Open a month to see totals by account.</p></div>`; return; }
  if (planState === 'idle' || (planState === 'ready' && planFolder !== DEST_FOLDER_ID)) loadPlan();
  if (history.key !== historyKey() || history.state === 'idle') loadHistory();
  const t = computeTotals();
  const r = accountTotals();
  const label = `${MONTHS[currentMonth.month]} ${currentMonth.year}`;
  const sumAcc = r.accounts.reduce((s, g) => s + g.paidP, 0);
  const reconciles = sumAcc + r.transfers.paidP === paiseOf(t.expPaid) && r.paidP === paiseOf(t.expPaid);
  const listed = r.accounts.filter(g => !g.unassigned);

  const recon = `<div class="dash-panel acct-recon${reconciles ? '' : ' is-alert'}">
      <div class="acct-recon-row"><span>Expenses paid in ${escHtml(label)}</span><strong class="num">${fmt(t.expPaid)}</strong></div>
      <div class="acct-recon-row muted"><span>= accounts ${fmt(sumAcc / 100)}${r.transfers.paidP ? ` + card bills &amp; transfers ${fmt(r.transfers.paidP / 100)}` : ''}</span>
        <span class="acct-check">${icon(reconciles ? 'checkCircle' : 'alertCircle')} ${reconciles ? 'Matches the Dashboard' : 'Does not match — please report this'}</span></div>
      ${t.expPending || t.expDelayed ? `<div class="acct-recon-row muted"><span>Still to pay (pending + delayed)</span><span class="num">${fmt(addMoney(t.expPending, t.expDelayed))}</span></div>` : ''}
    </div>`;

  const cards = r.accounts.map(g => `
      <details class="acct-card${g.unassigned ? ' is-unassigned' : ''}">
        <summary>
          <span class="acct-head"><span class="acct-name">${escHtml(g.name)}</span>
            ${g.unassigned ? '<span class="acct-kind kind-none">No account</span>' : g.kind ? `<span class="acct-kind ${kindClass(g.kind)}">${escHtml(g.kind)}</span>` : (g.listed ? '' : '<span class="acct-kind kind-none">Not in your list</span>')}${g.archived ? '<span class="acct-kind kind-none">Archived</span>' : ''}</span>
          <span class="acct-total"><span class="acct-sub">Total paid</span><strong class="num">${fmt(g.paidP / 100)}</strong><span class="acct-sub">${g.count} ${g.count === 1 ? 'entry' : 'entries'}${g.openP ? ` · + ${fmt(g.openP / 100)} to pay` : ''}</span></span>
          ${icon('chevronRight', 'acct-chev')}
        </summary>
        <div class="acct-body">
          ${g.unassigned ? `<p class="panel-note">Expenses with no <strong>Account Used</strong> and no linked Payment Mode. Pick the account in the expense table, or link a card's Payment Mode below — nothing is guessed.</p>${unassignedModesHtml(g)}` : ''}
          ${g.receivedP ? `<p class="panel-note">${icon('checkCircle')} Bill payments to this account this month: <strong>${fmt(g.receivedP / 100)}</strong> (not counted as spending)</p>` : ''}
          ${g.rows.length ? acctSectionsHtml(g.rows) : '<p class="panel-note">No expenses on this account this month.</p>'}
        </div>
      </details>`).join('');

  const transfersHtml = r.transfers.rows.length ? `${sectionHead('repeat', 'Card bills & transfers', 'not counted as spending')}
    <div class="dash-panel">
      <p class="panel-note">These rows pay off another account (for example a credit card bill). The purchases themselves are already counted on the card, so these are kept out of every account total. The Dashboard's Expenses Paid still includes them, as before.</p>
      <ul class="acct-entries">${r.transfers.rows.map(e => acctEntryHtml(e)).join('')}</ul>
      <div class="acct-group-head"><span>Total</span><span class="num">${fmt(r.transfers.paidP / 100)}${r.transfers.openP ? ` <span class="td-note">+ ${fmt(r.transfers.openP / 100)} to pay</span>` : ''}</span></div>
    </div>` : '';

  c.innerHTML = `${sectionHead('wallet', 'Expenses by account', label)}
    ${recon}
    ${planState === 'loading' ? `<p class="panel-note">${icon('clock')} Reading your account list from Drive…</p>` : ''}
    ${planState === 'error' ? `<p class="panel-note is-alert">${icon('alertCircle')} Couldn't read your account list: ${escHtml(planError)} <button type="button" class="btn btn-secondary btn-sm" onclick="planState='idle';loadPlan()">Retry</button></p>` : ''}
    <div class="acct-list">${cards || '<p class="panel-note">No expenses this month yet.</p>'}</div>
    ${!listed.length && planState === 'ready' ? `<p class="panel-note">Add your cards and bank accounts, then pick one in each expense's <strong>Account Used</strong> column.</p>` : ''}
    ${planState === 'ready' ? `<button type="button" class="btn btn-secondary btn-sm" onclick="openAccountsModal()">${icon('edit')} Manage accounts</button>` : ''}
    ${transfersHtml}
    ${accountTrendHtml()}
    <p class="panel-note">Totals follow the Dashboard's rules: <strong>Paid</strong> counts as spent; Pending and Delayed are still to pay. Income, savings, lending and Carry to Next Month are not expenses. ${hasChanges ? 'Includes unsaved changes.' : ''}</p>`;
}
// Paid per account for the open month and up to 5 earlier months (read from Drive, never changed)
function accountTrendHtml() {
  const live = { label: `${MONTHS[currentMonth.month].slice(0, 3)} ${String(currentMonth.year).slice(2)}`, s: accountMonthSummary(data), live: true };
  const past = (history.state === 'ready' ? history.months : []).slice(-5)
    .filter(m => m.totals && m.totals._accounts)
    .map(m => ({ label: `${m.short} ${String(m.year).slice(2)}`, s: m.totals._accounts }));
  const months = [...past, live];
  const head = sectionHead('chartBar', 'Month by month', 'paid, per account');
  if (months.length < 2) return `${head}<div class="dash-panel"><p class="panel-note">${history.state === 'loading' ? `${icon('clock')} Reading earlier months from Drive…` : 'Earlier months appear here once there is more than one month file.'}</p></div>`;
  // your current list (renames, archive, Payment Mode links) is applied to every month alike
  const names = Object.create(null);
  (plan.accounts || []).forEach(a => { names[accountKey(a.name)] = a.name; });
  months.forEach(m => {
    const r = resolveMonthSummary(m.s);
    Object.entries(r.names).forEach(([k, n]) => { if (!(k in names)) names[k] = n; });
    m.s = { ...m.s, byKey: r.byKey };
  });
  const keys = Object.keys(names).filter(k => months.some(m => m.s.byKey[k]))
    .sort((a, b) => (a === '') - (b === '') || months.reduce((s, m) => s + (m.s.byKey[b] || 0) - (m.s.byKey[a] || 0), 0));
  const cell = v => `<td class="num">${v ? fmt(v / 100) : '—'}</td>`;
  return `${head}<div class="dash-panel"><div class="table-scroll"><table class="trend-table acct-trend">
      <thead><tr><th>Account</th>${months.map(m => `<th class="num">${escHtml(m.label)}${m.live ? '*' : ''}</th>`).join('')}</tr></thead>
      <tbody>${keys.map(k => `<tr><td>${escHtml(k ? names[k] : 'Unassigned')}</td>${months.map(m => cell(m.s.byKey[k])).join('')}</tr>`).join('')}
        ${months.some(m => m.s.transfersP) ? `<tr class="muted"><td>Card bills &amp; transfers</td>${months.map(m => cell(m.s.transfersP)).join('')}</tr>` : ''}
        <tr class="total"><td>Expenses paid</td>${months.map(m => cell(m.s.paidP)).join('')}</tr></tbody></table></div>
    <p class="panel-note">* open month${hasChanges ? ', including unsaved changes' : ''}. Earlier months are read from Drive and never changed here.</p></div>`;
}
let accountsDraft = [];   // the list being edited; each account has a stable id
function newAccountId() { return 'acc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
// Payment Modes that name a specific card or bank, on this month's expenses with no Account Used,
// plus every mode already linked — with what linking would count (this month)
function linkableModes() {
  const out = new Map();
  const add = (mode, row) => {
    const k = accountKey(mode);
    if (!k || isGenericMode(mode)) return;
    const m = out.get(k) || { mode: String(mode).trim(), count: 0, paidP: 0, openP: 0 };
    if (row && !accountKey(row.transferTo)) {
      const paid = sameText(row.status, 'Paid');
      if (paid || sameText(row.status, 'Pending') || sameText(row.status, 'Delayed')) { m.count++; if (paid) m.paidP += toPaise(row.amount); else m.openP += toPaise(row.amount); }
    }
    out.set(k, m);
  };
  (plan.accounts || []).forEach(a => (a.modes || []).forEach(m => add(m, null)));   // your stored spelling is kept
  EXPENSE_SECTIONS.forEach(sec => (data[sec] || []).forEach(r => { if (!accountUsedOf(r)) add(r.paymentMode, r); }));
  // card modes seen only in earlier months (read for the trend table) can be linked too
  (history.state === 'ready' ? history.months : []).forEach(m => Object.keys(m.totals?._accounts?.byMode || {}).forEach(x => add(x, null)));
  return [...out.values()];
}
function openAccountsModal() {
  planEditGen = planGen;
  const ids = new Set();   // a hand-edited plan may repeat an id: each account gets its own
  accountsDraft = plan.accounts.map(a => { const id = a.id && !ids.has(a.id) ? a.id : newAccountId(); ids.add(id); return { ...a, id }; });
  const rows = accountsDraft.length ? accountsDraft : [{ id: newAccountId(), name: '', kind: '' }];
  const resolve = accountResolver(), links = modeLinkMap(accountsDraft);
  const unlisted = accountOptionList().filter(n => !resolve(n));
  const modes = linkableModes();
  document.getElementById('accountsForm').innerHTML = `
    <p class="form-hint">Name each card or bank account once (e.g. <em>SBI CC</em>, <em>SBI Savings</em>), then pick it in each expense's <strong>Account Used</strong>. To <strong>rename</strong>, edit the name — expenses saved under the old name keep counting for it; no month file is changed. <strong>Archive</strong> hides an account you no longer use from the dropdowns but keeps its history.</p>
    <div id="accountRows">${rows.map(accountRowHtml).join('')}</div>
    <button type="button" class="btn btn-secondary btn-sm" onclick="addAccountRow()">${icon('plus')} Add account</button>
    ${unlisted.length ? `<p class="form-hint">Already used in your entries: ${unlisted.map(n => `<button type="button" class="chip-btn" onclick="addAccountRow(this.dataset.name);this.remove()" data-name="${escAttr(n)}">${icon('plus')} ${escHtml(n)}</button>`).join(' ')}</p>` : ''}
    <h3 class="form-subhead">Link Payment Modes</h3>
    ${modes.length && accountsDraft.length ? `<p class="form-hint">Some entries have no Account Used, but their Payment Mode names a card or bank. Link a mode to count those entries — in every month — for that account. Only links you choose here are used; generic methods like UPI, Cash or NEFT are never linked. Unlinking is instant and changes no file. Accounts added just now can be linked after you save them.</p>
    <div id="modeLinks">${modes.map(m => { const cur = links.get(accountKey(m.mode)); return `<div class="mode-link-row" data-mode="${escAttr(m.mode)}">
        <span class="mode-link-name"><strong>${escHtml(m.mode)}</strong><span class="td-note">${m.count ? `${m.count} ${m.count === 1 ? 'entry' : 'entries'} this month · ${fmt(m.paidP / 100)} paid${m.openP ? ` · ${fmt(m.openP / 100)} to pay` : ''}` : 'no unassigned entries this month'}</span></span>
        <select class="form-select" aria-label="${escAttr('Account for ' + m.mode)}"><option value="">Not linked</option>${[...accountsDraft].sort((x, y) => x.name.localeCompare(y.name, 'en', { sensitivity: 'base', numeric: true })).map(a => `<option value="${escAttr(a.id)}"${cur && cur.id === a.id ? ' selected' : ''}>${escHtml(a.name)}</option>`).join('')}</select>
      </div>`; }).join('')}</div>`
      : `<p class="form-hint">${accountsDraft.length ? 'No Payment Mode on this month’s unassigned entries names a specific card or bank.' : 'Save your accounts first; then card names used as Payment Mode can be linked here.'}</p>`}
    <p class="form-error" id="accountsError" role="alert"></p>`;
  syncInputValues('accountsForm');
  openModal('accountsModal');
}
// one editable row; data-id ties it to the saved account, so editing its name is a rename
function accountRowHtml(a) {
  const old = (a.aliases || []).length ? `<span class="account-aliases">Earlier: ${a.aliases.map(escHtml).join(', ')}</span>` : '';
  return `<div class="account-row${a.archived ? ' is-archived' : ''}" data-id="${escAttr(a.id || '')}" data-archived="${a.archived ? '1' : ''}">
    <input class="form-input" aria-label="Account name" maxlength="40" placeholder="e.g. SBI CC" value="${escAttr(a.name || '')}">
    <select class="form-select" aria-label="Account type"><option value="">Type…</option>${ACCOUNT_KINDS.map(k => `<option${k === a.kind ? ' selected' : ''}>${escHtml(k)}</option>`).join('')}</select>
    ${a.name ? `<button type="button" class="btn btn-secondary btn-sm acct-archive-btn" onclick="toggleAccountArchived(this)">${a.archived ? 'Restore' : 'Archive'}</button>` : ''}
    <button type="button" class="icon-btn" aria-label="Remove account" onclick="this.parentElement.remove()">${icon('x')}</button>
    ${a.archived ? '<span class="acct-kind kind-none account-archived-tag">Archived</span>' : ''}${old}</div>`;
}
function toggleAccountArchived(btn) {
  const row = btn.closest('.account-row'), on = !row.dataset.archived;
  row.dataset.archived = on ? '1' : '';
  row.classList.toggle('is-archived', on);
  btn.textContent = on ? 'Restore' : 'Archive';
  row.querySelector('.account-archived-tag')?.remove();
  if (on) btn.insertAdjacentHTML('afterend', '<span class="acct-kind kind-none account-archived-tag">Archived</span>');
}
function addAccountRow(name = '') {
  const box = document.getElementById('accountRows');
  box.insertAdjacentHTML('beforeend', accountRowHtml({ id: newAccountId(), name }));
  const input = box.lastElementChild.querySelector('input');
  input.value = name;                       // only the new row: rows being edited keep what was typed
  if (!name) input.focus();
}
async function saveAccounts() {
  const err = document.getElementById('accountsError');
  const accounts = [], problems = [], owner = new Map();   // every name and earlier name → account
  const byId = new Map();
  document.querySelectorAll('#accountRows .account-row').forEach(row => {
    const name = row.querySelector('input').value.trim().replace(/\s+/g, ' '), kind = row.querySelector('select').value;
    if (!name) return;
    if (name.length > 40) { problems.push(`${name.slice(0, 20)}…: name is too long`); return; }
    if (/[\u0000-\u001f<>]/.test(name)) { problems.push(`${name}: use letters, numbers and simple punctuation`); return; }
    if (accountKey(name) === 'unassigned') { problems.push(`"${name}" is reserved for expenses with no account`); return; }
    const id = row.dataset.id || newAccountId(), prev = accountsDraft.find(a => a.id === id), k = accountKey(name);
    // a rename keeps the old name (and any earlier ones) so saved expenses still count here
    const aliases = [];
    [...(prev ? prev.aliases || [] : []), ...(prev ? [prev.name] : [])].forEach(n => {
      const ak = accountKey(n);
      if (ak && ak !== k && !aliases.some(x => accountKey(x) === ak)) aliases.push(String(n).trim());
    });
    for (const n of [name, ...aliases]) {
      const nk = accountKey(n), other = owner.get(nk);
      if (other) { problems.push(nk === k && accountKey(other) === k ? `${name}: listed twice` : `${name}: "${n}" is already used by ${other}`); return; }
    }
    [name, ...aliases].forEach(n => owner.set(accountKey(n), name));
    // keep any other fields a newer version may have stored on the account
    const a = { ...(prev || {}), id, name };
    delete a.kind; delete a.aliases; delete a.archived; delete a.modes;
    if (ACCOUNT_KINDS.includes(kind)) a.kind = kind;
    if (aliases.length) a.aliases = aliases;
    if (row.dataset.archived) a.archived = true;
    accounts.push(a); byId.set(id, a);
  });
  // Payment Mode links: only the ones chosen here (a removed account loses its links)
  document.querySelectorAll('#modeLinks .mode-link-row').forEach(r => {
    const a = byId.get(r.querySelector('select').value), mode = r.dataset.mode;
    if (a && mode && !isGenericMode(mode)) (a.modes = a.modes || []).push(mode);
  });
  if (problems.length) { err.textContent = problems.join(' · '); return; }
  err.textContent = '';
  if (planEditorOutdated('accountsError', openAccountsModal)) return;
  await commitPlan({ ...plan, accounts }, 'accountsModal', 'Accounts saved');
}
function fmtGoalDate(s) { const m = /^(\d{4})-(0[1-9]|1[0-2])/.exec(String(s)); return m ? `${MONTHS[Number(m[2]) - 1].slice(0, 3)} ${m[1]}` : String(s); }

// ── Budget & goal editors (saved straight to the plan file) ──
function moneyFieldError(v, { required = false, allowZero = true } = {}) {
  const s = String(v ?? '').trim();
  if (!s) return required ? 'Required' : '';
  if (!isMoneyText(s)) return 'Enter an amount like 25000 or 25,000.50';
  const p = toPaise(s);
  if (p < 0) return 'Must not be negative';
  if (!allowZero && p === 0) return 'Must be more than zero';
  if (p > MAX_AMOUNT * 100) return 'Too large';
  return '';
}
// The plan was re-read from Drive (changed on another device) since this editor was filled:
// saving the form would replace those changes. Refill it with the latest values instead.
function planEditorOutdated(errId, refill) {
  if (planEditGen === planGen) return false;
  refill();
  const err = document.getElementById(errId);
  if (err) err.textContent = 'Your plan was changed on another device — this form now shows the latest version. Make your change again.';
  return true;
}
// A refilled form must show the values it was built with — WebKit can carry typed text over to
// the rebuilt inputs, so set each value explicitly
function syncInputValues(formId) {
  document.querySelectorAll(`#${formId} input`).forEach(el => { el.value = el.getAttribute('value') ?? ''; });
}
function openBudgetModal() {
  planEditGen = planGen;
  const cats = alphaSort([...new Set(EXPENSE_SECTIONS.flatMap(k => (data[k] || []).map(r => String(r.category ?? '').trim()).filter(Boolean)))]);
  const catRows = (plan.budgets.categories.length ? plan.budgets.categories : [{ name: '', limit: '' }]);
  document.getElementById('budgetForm').innerHTML = `
    <p class="form-hint">Leave a limit empty for no budget. Amounts are compared with what you <strong>paid</strong> this month.</p>
    <fieldset class="form-fieldset"><legend>By section</legend>${EXPENSE_SECTIONS.map(k => `
      <div class="form-group form-inline"><label class="form-label" for="bud-${k}">${SECTION_LABELS[k]}</label>
        <input class="form-input" id="bud-${k}" inputmode="decimal" autocomplete="off" value="${escAttr(plan.budgets.sections[k] ?? '')}" placeholder="No limit"></div>`).join('')}
    </fieldset>
    <fieldset class="form-fieldset"><legend>By category</legend>
      <datalist id="budgetCats">${cats.map(c => `<option value="${escAttr(c)}">`).join('')}</datalist>
      <div id="budgetCatRows">${catRows.map(budgetCatRowHtml).join('')}</div>
      <button type="button" class="btn btn-secondary btn-sm" onclick="addBudgetCatRow()">${icon('plus')} Add category</button>
    </fieldset>
    <p class="form-error" id="budgetError" role="alert"></p>`;
  syncInputValues('budgetForm');
  openModal('budgetModal');
}
function budgetCatRowHtml(c) {
  return `<div class="budget-cat-row"><input class="form-input" list="budgetCats" aria-label="Category" placeholder="Category" value="${escAttr(c.name || '')}">
    <input class="form-input" inputmode="decimal" aria-label="Monthly limit" placeholder="Limit" value="${escAttr(c.limit ?? '')}">
    <button type="button" class="icon-btn" aria-label="Remove category" onclick="this.parentElement.remove()">${icon('x')}</button></div>`;
}
function addBudgetCatRow() { document.getElementById('budgetCatRows').insertAdjacentHTML('beforeend', budgetCatRowHtml({})); }
async function saveBudgets() {
  const err = document.getElementById('budgetError');
  const sections = {}, categories = [], problems = [];
  EXPENSE_SECTIONS.forEach(k => {
    const v = document.getElementById('bud-' + k).value.trim();
    const e = moneyFieldError(v);
    if (e) problems.push(`${SECTION_LABELS[k]}: ${e}`); else if (v) sections[k] = v;
  });
  const seen = new Set();
  document.querySelectorAll('#budgetCatRows .budget-cat-row').forEach(row => {
    const [nameEl, limitEl] = row.querySelectorAll('input');
    const name = nameEl.value.trim(), limit = limitEl.value.trim();
    if (!name && !limit) return;
    if (!name) { problems.push('A category limit needs a category name'); return; }
    if (name.length > 60) { problems.push(`${name.slice(0, 20)}…: name is too long`); return; }
    if (seen.has(name.toLowerCase())) { problems.push(`${name}: listed twice`); return; }
    const e = moneyFieldError(limit, { required: true });
    if (e) { problems.push(`${name}: ${e}`); return; }
    seen.add(name.toLowerCase()); categories.push({ name, limit });
  });
  if (problems.length) { err.textContent = problems.join(' · '); return; }
  err.textContent = '';
  if (planEditorOutdated('budgetError', openBudgetModal)) return;
  await commitPlan({ ...plan, budgets: { ...plan.budgets, sections, categories } }, 'budgetModal', 'Budgets saved');
}
let goalEditing = null;   // id of the goal being edited (never its position: a reload can reorder goals)
function openGoalModal(i) {
  planEditGen = planGen;
  goalEditing = i >= 0 ? (plan.goals[i]?.id ?? null) : null;
  if (i >= 0 && !plan.goals[i]) i = -1;
  const g = i >= 0 ? plan.goals[i] : { name: '', target: '', saved: '', targetDate: '', monthly: '' };
  document.getElementById('goalModalTitle').textContent = i >= 0 ? 'Update goal' : 'New savings goal';
  document.getElementById('goalForm').innerHTML = `
    <div class="form-group"><label class="form-label" for="goalName">Goal name</label><input class="form-input" id="goalName" maxlength="60" value="${escAttr(g.name)}" placeholder="e.g. Emergency fund"></div>
    <div class="form-group"><label class="form-label" for="goalTarget">Target amount (₹)</label><input class="form-input" id="goalTarget" inputmode="decimal" value="${escAttr(g.target ?? '')}"></div>
    <div class="form-group"><label class="form-label" for="goalSaved">Saved so far (₹)</label><input class="form-input" id="goalSaved" inputmode="decimal" value="${escAttr(g.saved ?? '')}" placeholder="0"></div>
    <div class="form-group"><label class="form-label" for="goalDate">Target month <span class="muted">(optional)</span></label><input class="form-input" id="goalDate" type="month" value="${escAttr(String(g.targetDate || '').slice(0, 7))}"></div>
    <div class="form-group"><label class="form-label" for="goalMonthly">You plan to add each month (₹) <span class="muted">(optional)</span></label><input class="form-input" id="goalMonthly" inputmode="decimal" value="${escAttr(g.monthly ?? '')}"></div>
    <p class="form-hint">"On track" means your planned monthly amount covers what's still needed before the target month. Update "Saved so far" as you save.</p>
    <p class="form-error" id="goalError" role="alert"></p>`;
  syncInputValues('goalForm');
  document.getElementById('goalDelete').hidden = i < 0;
  openModal('goalModal');
}
async function saveGoal() {
  const v = id => document.getElementById(id).value.trim();
  const name = v('goalName'), target = v('goalTarget'), saved = v('goalSaved'), targetDate = v('goalDate'), monthly = v('goalMonthly');
  const problems = [];
  if (!name) problems.push('Name: Required');
  const et = moneyFieldError(target, { required: true, allowZero: false }); if (et) problems.push('Target: ' + et);
  const es = moneyFieldError(saved); if (es) problems.push('Saved so far: ' + es);
  const em = moneyFieldError(monthly); if (em) problems.push('Monthly: ' + em);
  if (targetDate && !/^\d{4}-\d{2}$/.test(targetDate)) problems.push('Target month: use YYYY-MM');
  if (problems.length) { document.getElementById('goalError').textContent = problems.join(' · '); return; }
  if (goalEditorOutdated()) return;
  const goals = [...plan.goals];
  const at = goalEditing != null ? goals.findIndex(x => x.id === goalEditing) : -1;
  const old = at >= 0 ? goals[at] : null;
  const g = { ...(old || {}), id: old?.id || ('g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), name, target, saved: saved || '0', targetDate, monthly };
  if (old) goals[at] = g; else goals.push(g);
  await commitPlan({ ...plan, goals }, 'goalModal', old ? 'Goal updated' : 'Goal added');
}
// Goal editor version of planEditorOutdated: reopen on the same goal (found by id), or close it
// if that goal no longer exists
function goalEditorOutdated() {
  if (planEditGen === planGen || goalEditing == null) return false;   // a new goal is just added to the latest plan
  const i = goalEditing != null ? plan.goals.findIndex(x => x.id === goalEditing) : -1;
  if (goalEditing != null && i < 0) {
    closeModal('goalModal');
    showToast('This goal was deleted on another device — nothing was saved', 'error');
    return true;
  }
  return planEditorOutdated('goalError', () => openGoalModal(i));
}
async function deleteGoal() {
  if (goalEditorOutdated()) return;
  const g = goalEditing != null ? plan.goals.find(x => x.id === goalEditing) : null;
  if (!g) return;
  closeModal('goalModal');
  const gen = planGen;
  if (!await showConfirmModal('Delete goal?', `Delete the goal <strong>${escHtml(g.name)}</strong>? Your month entries are not affected.`, 'danger')) return;
  // the plan was re-read while the dialog was open: the user confirmed against older data
  if (gen !== planGen) { showToast('Your plan changed while you were confirming — nothing was deleted. Check it and try again.', 'error'); return; }
  await commitPlan({ ...plan, goals: plan.goals.filter(x => x.id !== g.id) }, null, 'Goal deleted');
}
async function commitPlan(next, modalId, okMsg) {
  const btns = modalId ? document.querySelectorAll(`#${modalId} .btn-primary`) : [];
  btns.forEach(b => b.disabled = true);
  try {
    showToast('Saving your plan to Drive…', 'info');
    await savePlan(next);
    if (modalId) closeModal(modalId);
    showToast(okMsg, 'success');
  } catch (e) {
    showToast('Plan not saved — ' + e.message, 'error');   // the editor stays open with the user's input
  } finally {
    btns.forEach(b => b.disabled = false);
    if (currentTab === 'insights' || currentTab === 'accounts') switchTab(currentTab);
  }
}

// ── MONTH PICKER ──────────────────────────────────────────────────────────
function showMonthPicker() {
  pickerMonth={...currentMonth};
  document.getElementById('yearDisplay').textContent=pickerMonth.year;
  renderMonthGrid(); openModal('monthModal');
}
function renderMonthGrid() {
  document.getElementById('monthGrid').innerHTML=MONTHS.map((m,i)=>
    `<button type="button" class="month-chip ${i===pickerMonth.month?'selected':''}" aria-pressed="${i===pickerMonth.month}" onclick="selMonth(${i})">${m.slice(0,3)}</button>`
  ).join('');
}
// Re-rendering replaces the chips — keep keyboard focus on the one just chosen
function selMonth(i) { pickerMonth.month=i; renderMonthGrid(); document.querySelectorAll('#monthGrid .month-chip')[i]?.focus(); }
function changeYear(d) {
  pickerMonth.year += d;
  document.getElementById('yearDisplay').textContent = pickerMonth.year;
}
async function applyMonth() {
  // Re-picking the month already open changes nothing — don't throw away the loaded file
  if (pickerMonth.month === currentMonth.month && pickerMonth.year === currentMonth.year) { closeModal('monthModal'); return; }
  if (hasChanges) {
    const ok = await showConfirmModal(
      'Unsaved Changes',
      'You have unsaved changes in this month. Switching months will <strong>discard them</strong>. Continue?',
      'danger'
    );
    if (!ok) { closeModal('monthModal'); return; }
  }
  loadSeq++;   // abandon any load still running for the old month
  currentMonth={...pickerMonth}; updateMonthDisplay(); closeModal('monthModal');
  currentFileId=null; currentFileModified=null; currentFileRev=null;
  hasChanges=false; document.getElementById('syncBar').classList.remove('visible');
  resetData(); setFileStatus(false); switchTab(currentTab);
}
function updateMonthDisplay() {
  document.getElementById('monthDisplay').textContent=MONTHS[currentMonth.month]+' '+currentMonth.year;
}

// ── SETTINGS ──────────────────────────────────────────────────────────────
function openSettingsModal() {
  document.getElementById('cfgClientId').value=CLIENT_ID;
  document.getElementById('cfgMasterId').value=MASTER_FILE_ID;
  document.getElementById('cfgFolderId').value=DEST_FOLDER_ID;
  openModal('settingsModal');
}
function openSetupFromSplash() { openSettingsModal(); }
function saveSettings() {
  const cid=document.getElementById('cfgClientId').value.trim();
  const mid=document.getElementById('cfgMasterId').value.trim();
  const fid=document.getElementById('cfgFolderId').value.trim();
  const bad = [[mid, 'Master JSON File ID'], [fid, 'Destination Folder ID']].filter(([v]) => v && !DRIVE_ID_RE.test(v)).map(([, n]) => n);
  if (cid && !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(cid)) bad.unshift('Google OAuth Client ID');
  if (bad.length) { showToast(`Not saved — ${bad.join(' and ')} ${bad.length > 1 ? "don't" : "doesn't"} look right. Copy it again from Google Drive / Cloud Console.`, 'error'); return; }
  if (cid){ CLIENT_ID=cid;      localStorage.setItem('st_client_id',cid); }
  if (mid){ MASTER_FILE_ID=mid; localStorage.setItem('st_master_id',mid); }
  if (fid){ DEST_FOLDER_ID=fid; localStorage.setItem('st_folder_id',fid); }
  closeModal('settingsModal');
  showToast('Settings saved!','success');
}

// ── THEME ─────────────────────────────────────────────────────────────────
function toggleTheme() {
  const isDay=document.body.classList.toggle('day');
  localStorage.setItem('st_theme', isDay?'day':'night');
}
function keepFocusClear(el) {
  if (!el || !el.getBoundingClientRect || el.closest('header, #syncBar, .modal-overlay, #sessionBar')) return;
  const r = el.getBoundingClientRect();
  if (!r.height) return;
  const head = document.querySelector('.app-header');
  const bar  = document.getElementById('syncBar');
  const top    = head ? Math.max(0, head.getBoundingClientRect().bottom) : 0;
  const bottom = bar && bar.classList.contains('visible') ? bar.getBoundingClientRect().top : window.innerHeight;
  if (r.height > bottom - top) return;                      // can't fit: leave it to the browser
  if (r.bottom > bottom)   window.scrollBy(0, r.bottom - bottom + 8);
  else if (r.top < top)    window.scrollBy(0, r.top - top - 8);
}
function applyStoredTheme() {
  // Light mode is the default (iOS-style); only apply dark mode if explicitly chosen
  if (localStorage.getItem('st_theme') !== 'night') document.body.classList.add('day');
}

// ── HELPERS ───────────────────────────────────────────────────────────────
function setFileStatus(linked) {
  const el=document.getElementById('fileStatus');
  el.className='file-status'+(linked?' linked':'');
  el.innerHTML=`<div class="dot"></div><span>${linked?getFileName():'No file'}</span>`;
}
// Sign-out leaves nothing of the last session in the page: rendered tables, dialog fields, the
// master.json editor and the cached master columns (CERT-SEC-2)
function clearSessionDom() {
  const c = document.getElementById('content');
  releaseTables(c);
  if (c) c.innerHTML = '';
  [...modalStack].reverse().forEach(m => closeModal(m.id));
  ['restoreBody', 'accountsForm', 'budgetForm', 'goalForm', 'confirmModalBody'].forEach(id => {
    const el = document.getElementById(id); if (el) el.innerHTML = '';   // built from your figures (audit A-5)
  });
  restoreCandidate = null;
  document.querySelectorAll('.modal-overlay input, .modal-overlay textarea').forEach(el => {
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = el.defaultChecked; else el.value = '';
  });
  masterEditor = null; SCHEMAS_MASTER = {}; historyCache.clear();
}
function resetData() { hideRemoteBar(); nextSyncStatus=null; data={}; monthExtras={}; SCHEMAS={}; prevMonth=null; pendingCarrySource=null; sectionFilters={}; }
// Closed dialogs are `inert` (out of keyboard focus and the accessibility tree). This is set on the
// dialog itself rather than inherited through CSS visibility: WebKit could leave a just-opened
// dialog's text inputs with a stale inherited `visibility:hidden` (unreachable by keyboard).
// An open dialog is modal for keyboard and assistive-technology users too (CERT-UX-4/5/6, CERT-UX gap):
// the page behind it and any dialog below it are inert, focus moves into it, Tab stays inside it,
// and closing it returns focus to the control that opened it.
const modalStack = [];   // [{ id, opener }] — last = the dialog in front
const modalOpeners = {};  // id → the control that last opened it (outlives the stack entry)
let lastFocusReturn = null;   // where the last closed dialog sent focus (a follow-up dialog returns there too)
function syncModalInert() {
  const top = modalStack.length ? modalStack[modalStack.length - 1].id : null;
  const splash = document.getElementById('splash'), app = document.getElementById('app');
  if (splash) splash.inert = !!top;
  // everything behind the dialog is inert except the "session expired" bar, which is shown above
  // the dialog so you can reconnect without closing it (and losing what you typed) — audit A-1
  if (app) { app.inert = false; [...app.children].forEach(ch => { ch.inert = !!top && ch.id !== 'sessionBar'; }); }
  document.body.classList.toggle('modal-open', !!top);
  document.querySelectorAll('.modal-overlay').forEach(el => { el.inert = el.id !== top; });
}
function sessionBarButton() {
  const bar = document.getElementById('sessionBar');
  return bar && !bar.hidden ? bar.querySelector('button') : null;
}
function modalFocusables(el) {
  return [...el.querySelectorAll('button, [href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter(x => !x.disabled && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden');
}
function openModal(id) {
  const el = document.getElementById(id);
  const at = modalStack.findIndex(m => m.id === id);
  const kept = at >= 0 ? modalStack.splice(at, 1)[0].opener : null;   // re-opened: move it to the front, keep its opener
  const active = document.activeElement;
  // focus fell to <body> because the page re-rendered right after a dialog closed (Add Entry →
  // "Also add to Master?"): this follow-up dialog returns focus where the first one did (audit A-7)
  const opener = kept || (el.contains(active) ? null : (!active || active === document.body) ? lastFocusReturn : active);
  modalStack.push({ id, opener });
  if (opener && opener !== document.body) modalOpeners[id] = opener;
  el.classList.add('open');
  syncModalInert();
  const title = el.querySelector('.modal-title');      // dialogs are named by their visible title
  if (title) { if (!title.id) title.id = id + 'Heading'; el.querySelector('.modal')?.setAttribute('aria-labelledby', title.id); el.setAttribute('aria-labelledby', title.id); }
  requestAnimationFrame(() => {                        // after the caller's own focus() (e.g. "No" on confirms)
    if (!el.classList.contains('open') || el.contains(document.activeElement)) return;
    const f = modalFocusables(el), field = f.find(x => x.matches('input, select, textarea'));
    (field || f[0])?.focus();
  });
}
function liveOpener(el) {
  if (!el || el.isConnected) return el;
  const handler = el.getAttribute && el.getAttribute('onclick');   // same control, redrawn: same handler
  return (el.id && document.getElementById(el.id))
    || (handler && [...document.querySelectorAll('[onclick]')].find(x => x.getAttribute('onclick') === handler)) || null;
}
function closeModal(id) {
  const el = document.getElementById(id);
  el.classList.remove('open');
  const at = modalStack.findIndex(m => m.id === id);
  const entry = at >= 0 ? modalStack.splice(at, 1)[0] : null;
  syncModalInert();
  el.inert = true;
  // focus back to what opened the dialog (if it still exists and can take focus)
  let back = entry && entry.opener;
  // the opener was inside a dialog that has closed meanwhile (Add Entry → "Also add to Master?"):
  // go back to what opened THAT dialog
  for (let hop = 0; back && hop < 5; hop++) {
    const host = back.closest && back.closest('.modal-overlay');
    if (!host || host.classList.contains('open')) break;
    back = modalOpeners[host.id] || null;
  }
  // the opener was re-rendered meanwhile (e.g. adding a row redraws the sheet): use its replacement
  back = liveOpener(back);
  const target = back && back !== document.body ? back : null;
  if (target && target.isConnected && !target.closest('[inert]')) target.focus();
  else if (modalStack.length) { const top = document.getElementById(modalStack[modalStack.length - 1].id); modalFocusables(top)[0]?.focus(); }
  // the caller may redraw the page right after closing (Add Entry): if focus then fell to <body>,
  // put it on the redrawn control (audit A-7). lastFocusReturn only serves a dialog opened in this
  // same step, so it is cleared right after (re-review N-3)
  lastFocusReturn = target;
  if (target) setTimeout(() => {
    const keep = lastFocusReturn === target;
    if (keep) lastFocusReturn = null;
    if (modalStack.length || (document.activeElement && document.activeElement !== document.body)) return;
    const again = liveOpener(target);
    if (again && again.isConnected && !again.closest('[inert]')) again.focus();
  }, 0);
}
// Closing without choosing — the confirm dialog counts that as "No"
function dismissModal(id) { if (id === 'confirmModal') answerConfirm(false); else if (id === 'restoreModal') cancelRestore(); else closeModal(id); }

let toastTimer;
// A warning shown with sticky=true stays up for its full time: a routine message that follows it
// ("Data loaded!", carry-over results) waits until it has gone instead of replacing it; a new error
// still shows at once (final review: the oversized-amount / duplicate-file warnings were overwritten)
let stickyUntil = 0, afterSticky = null, afterStickyTimer;
function showToast(msg, type='info', ms = 3500, sticky = false) {
  const now = Date.now();
  if (!sticky && type !== 'error' && now < stickyUntil) {
    afterSticky = [msg, type, ms];
    clearTimeout(afterStickyTimer);
    afterStickyTimer = setTimeout(() => { const a = afterSticky; afterSticky = null; if (a) showToast(...a); }, stickyUntil - now + 50);
    return;
  }
  if (sticky) stickyUntil = now + ms;
  else if (type === 'error') { stickyUntil = 0; afterSticky = null; clearTimeout(afterStickyTimer); }
  const t=document.getElementById('toast');
  const ico = { success:'checkCircle', error:'alertCircle', info:'info' }[type] || 'info';
  t.innerHTML = icon(ico) + `<span>${escHtml(msg)}</span>`;
  t.className = `toast ${type} show`;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.classList.remove('show'), ms);
}

// ── INIT ──────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {
  // Migrate: if localStorage has the old master ID, replace with new one
  const OLD_MASTER_ID = '1w91ZLfxhFA9yTorZHrVQGSQ9k0U8c0ny';
  if (localStorage.getItem('st_master_id') === OLD_MASTER_ID) {
    localStorage.setItem('st_master_id', DEFAULT_MASTER_ID);
    MASTER_FILE_ID = DEFAULT_MASTER_ID;
  }

  hydrateIcons();
  applyStoredTheme();
  if (CLIENT_ID) loadGIS();   // preload, so the sign-in tap can open Google's window directly
  updateMonthDisplay();
  renderMonthGrid();
  document.querySelectorAll('.modal-overlay').forEach(el=>{
    el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true');
    el.addEventListener('click', e=>{ if(e.target===el && e.detail <= 1) dismissModal(el.id); });   // not the 2nd click of a double-click
  });
  // The 2nd click of a double-click must not answer the NEXT question that appears under the pointer
  // (e.g. "Delete row?" → Yes, Yes would also say Yes to "Also delete from Master?") — CERT-FUNC-02/03
  document.getElementById('confirmModalYes').addEventListener('click', e => { if (e.detail > 1) return; answerConfirm(true); });
  document.getElementById('confirmModalNo') .addEventListener('click', e => { if (e.detail > 1) return; answerConfirm(false); });
  // Tab and Shift+Tab cycle inside the dialog in front
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !modalStack.length) return;
    const top = document.getElementById(modalStack[modalStack.length - 1].id), f = modalFocusables(top);
    const reconnect = sessionBarButton();
    if (reconnect) f.unshift(reconnect);   // the reconnect bar is reachable from an open dialog
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
  });
  // WCAG 2.2 2.4.11: keep the focused control clear of the sticky header and the unsaved bar.
  // CSS scroll-padding covers Chromium; Firefox/Safari don't scroll a partly visible element.
  // Keyboard focus only (a click/tap already targets something visible), and after the
  // browser's own scroll-into-view.
  let pointerInput = false;   // was the latest input a click/tap (true) or a key (false)?
  document.addEventListener('pointerdown', () => { pointerInput = true; }, true);
  document.addEventListener('keydown',     () => { pointerInput = false; }, true);
  document.addEventListener('focusin', e => {
    if (pointerInput) return;
    const el = e.target;
    requestAnimationFrame(() => { if (document.activeElement === el) keepFocusClear(el); });
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = [...document.querySelectorAll('.modal-overlay.open')].pop();
    if (open) dismissModal(open.id);
  });
});
