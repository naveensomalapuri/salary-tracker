# Automatic Next Month Sync: manual test with real Google Drive

All automated tests use a simulated Drive. This procedure checks the feature once against **real** Google Drive and the live app, after the owner has approved merging and deployment.

It never touches a real month. It uses only **far-future test months** in 2030, whose files you delete at the end.

**Time:** about 10 minutes. **Who:** the owner, signed in with their own Google account.

## Before you start

- Open the live app and hard-reload it (Shift + Reload) so it uses the new version. The page source (View Source) should contain `script.js?v=20261230sync1`.
- Do **not** change any setting.
- First check in Google Drive that you have **no** `…-2030_Salary_Tracker.json` files. If you do, use another future year with no files and replace 2030 below. Real month files stay untouched because only that year is used.
- To reach 2030 in the month picker, use the › arrow next to the year.

## A. Next month already exists (the main case)

1. Pick **December 2030** → **Load / Create Month File**. A file `December-2030_Salary_Tracker.json` is created from master.json.
2. Add one Variable expense, `Test existing`, ₹1.00, status Paid, and **Save**.
3. Pick **November 2030** → **Load / Create Month File**.
4. In **Next Month**, add `Test sync`, ₹2.00, Apply To **Variable**, Account Used any account (note which), then **Save**.
5. Expected:
   - The message "November saved. 1 Next Month entry synced to December."
   - The row now shows **Migrated**.
   - The Next Month tab shows no Staged count.
6. **Without opening December in the app**, open `December-2030_Salary_Tracker.json` in Google Drive (preview or download). Expected:
   - `variable` holds **both** `Test existing` (₹1, Paid) and `Test sync` (₹2, **Pending**, the same account, `_carriedFrom: "November 2030"`).
   - `_carriedSourceIds` lists one id.
7. Save November once more after any small edit, then check December again: `Test sync` must still appear **once**.

## B. Next month does not exist

8. Check in Drive that there is **no** `March-2030_Salary_Tracker.json`.
9. Pick **February 2030** → Load / Create. Add Next Month `Test create`, ₹3.00, and **Save**.
10. Expected:
    - The message "February saved. 1 Next Month entry synced to March (its file was created)."
    - In Drive there is exactly **one** `March-2030_Salary_Tracker.json`, created from master.json, and it contains `Test create` as Pending.

## C. Second device or tab (optional)

11. Open December 2030 in a second browser tab, then leave it untouched.
12. In the first tab, open November 2030, add Next Month `Test stale`, ₹4.00, and Save. It syncs to December.
13. In the second tab, add any row to December and **Save**. Expected:
    - "File changed on Drive" appears, together with the message "1 Next Month entry synced into this month from another device was added here".
    - Choose **Yes**. December in Drive still holds `Test stale` once, plus the second tab's row.

## D. Clean up

14. In Google Drive, delete every `…-2030_Salary_Tracker.json` file (February, March, November and December 2030). Empty them from Trash if you wish.

## Report

Note for each step **pass / fail** and copy any error message. A failure at step 6 or 7 means: do not rely on the feature, and report it. The data in real months is unaffected either way.

## Not covered by this procedure

These are the known limits; see AUTO_NEXT_MONTH_SYNC_DESIGN.md §8.

- Two devices saving within milliseconds of each other.
- Drive listing delays after a lost create response.
- Old cached copies of the app on other devices.
