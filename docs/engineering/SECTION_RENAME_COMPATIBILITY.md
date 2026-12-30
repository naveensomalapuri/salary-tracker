# Section rename — backward compatibility (December 2026)

**Change:** names shown on screen only.

| Stored (unchanged) | Shown before | Shown now |
|---|---|---|
| JSON key `semifixed`; Apply To value `"Semi Fixed"` | Semi Fixed | **Bills & Utilities** |
| JSON key `nextmonth` | Next Month | **Carry to Next Month** |

Nothing in master.json, month files, the plan file (budgets are keyed `semifixed`) or account
assignments changes. The Excel export shows the new names.

## Why the stored Apply To value stays "Semi Fixed"

A Next Month row's `targetSection` decides which table it is carried into. Every app version since
the Next Month tab was added maps the exact text `"Semi Fixed"` to `semifixed`. The version live
before this change (`29e01f3`) maps any value it does not know — including `"Bills & Utilities"` —
to **Variable**, without a message (verified by running its real code: RN-U4, RN-U10).

A first draft of this change saved `"Bills & Utilities"`. A tab still running the old version
would then have carried those entries into Variable. That draft was replaced before any push. The
final version:

- saves `"Semi Fixed"` and shows it as "Bills & Utilities" (`targetLabel`, used by the dropdowns,
  the phone card view and the Excel export);
- reads `"Bills & Utilities"` too (any case or spacing), if a file holds it because someone typed
  it in, and writes it back as `"Semi Fixed"` the next time that month is saved with **Save**, so
  the old version reads it correctly from then on. (Sync and carry-over write back the rows they
  read as they are — they only mark them Migrated — so they leave such hand-typed text unchanged;
  a Migrated row is not carried again, by either version);
- shows another spelling of the same value (e.g. `" semi FIXED "`) as the one "Bills & Utilities"
  option, not as a second, identical-looking entry;
- names any entry with an Apply To it does not recognise in the sync / carry-over message. Such an
  entry still goes to Variable, as before, but no longer silently.

## Evidence

The frozen live version is kept in `tests/fixtures/live-29e01f3/` and runs next to the new code.

| Test | What it shows |
|---|---|
| RN-U1 | The new app saves `"Semi Fixed"`; the keys are unchanged; no `"Bills & Utilities"` anywhere in the file |
| RN-U2 | The screen shows "Bills & Utilities"; the dropdown is A→Z as shown; the option value is "Semi Fixed"; the table search finds the row by either name |
| RN-U3 | Old code reading a file the new code saved: same ids, every entry carried into the same table |
| RN-U4 | New code reading a file the old code saved: same ids and tables; re-saving changes no entry |
| RN-U5 | Old and new tabs saving the same month in turn, then each syncing: nothing duplicated |
| RN-U6 | Dashboard totals and account-wise totals identical in both versions, to the paisa |
| RN-U7 | Property, 300 runs: any order of saves by the two versions keeps every entry's table and id |
| RN-U8 / RN-E4 | An unrecognised Apply To is named in the message |
| RN-U9 | A row is not reported as "changed during sync" because of how its Apply To is written |
| RN-U10 | A hand-typed "Bills & Utilities": the old code would put it in Variable; after one save by the new app it does not |
| RN-E5 | Changing Apply To inside the table (desktop row / phone card) to "Bills & Utilities" saves "Semi Fixed" and syncs into Bills & Utilities |
| RN-E1 | An existing file opens under the new names and syncs into Bills & Utilities; the stored value stays "Semi Fixed" |
| RN-E2 | Added under "Bills & Utilities" → saved "Semi Fixed" → April's Bills & Utilities; Dashboard and Accounts add it up |
| RN-E3 | A stale tab running the old app (served from the fixture) syncs an entry the new app saved into Bills & Utilities; the new app reads the old app's entries; each lands once |

All browser tests use the fake Drive; they are not proof of real Google Drive behaviour.

## Residual risks

1. **A hand-typed "Bills & Utilities" read by an old tab.** If someone types `"Bills & Utilities"`
   into a month file (or into master.json's `nextmonth`, which new months are created from) on
   Drive by hand, and a tab still on the old version carries it before that month has been saved
   with Save in the new app, the old version puts it in Variable without a message. The new app
   never writes that value itself. Reloading the page removes the old version.
2. **Other unrecognised values still go to Variable.** This is the existing rule (DEFECT-06), now
   announced in the message rather than silent. Choosing a different destination would change an
   existing financial definition, so it is left as is.
3. **Excel export names changed.** Sheets "Semi Fixed Exp" and "Next Month (Reminder)" are now
   "Bills & Utilities" and "Carry to Next Month"; the Summary row "Semi Fixed Expenses" is now
   "Bills & Utilities". A spreadsheet or formula that looks up the old sheet or row names needs
   updating.
4. **Message wording.** Sync messages still say "N Next Month entries synced to April" (describing
   the entries, not naming the tab); the tab is named "Carry to Next Month" where a message points
   to it.
5. **Old tabs show the old names** ("Semi Fixed", "Next Month") until reloaded. The data is the same.
