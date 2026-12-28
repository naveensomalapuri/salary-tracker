# V2 Research: Drive Concurrency, Competitor Patterns, Safe Restore, Chart Accessibility, CI

Research date: 2026-12-28. Every claim cites a source listed at the end, as [S#]. **NOT VERIFIED** marks claims that no official source confirms or that were not tested against a real account.

---

## 1. Optimistic concurrency on Google Drive v3

### 1.1 Does `files.update` honor `If-Match` / ETag in v3?

- **The ETag field was removed in v3.** The official v2→v3 reference lists `etag` as "n/a" in v3 for the `Files`, `About`, `Permissions`, `Revisions` and `Apps` resources. It is also "n/a" as a parameter of `files.list`, `changes.list`, `permissions.list` and `revisions.list` [S1].
- **The v3 `files.update` reference does not mention `If-Match`, ETags or preconditions.** The documented upload URI is `PATCH https://www.googleapis.com/upload/drive/v3/files/{fileId}` [S2].
- The Drive performance guide mentions ETags only conditionally: "If ETags are used by the API, the server updates ETag values when it successfully processes a patch request". It does not document `If-Match` or `If-None-Match` [S3].
- A November 2026 Google developer forum thread asks this exact question for `uploadType=media`. It has **no official Google answer** [S4].
- A third-party project (RxDB) uses the **v2** metadata `etag` sent as `If-Match`. It reports that the `ETag` header on an `alt=media` download is a content ETag, not the file ETag. This was tested against a mock, not documented by Google [S5].
- **Conclusion:** server-side compare-and-swap through `If-Match` on v3 `files.update` is **NOT documented and NOT VERIFIED**. Do not rely on it. Treat Drive v3 as having **no atomic conditional write**.

### 1.2 Field semantics

| Field | Official text | Notes |
|---|---|---|
| `version` | "A monotonically increasing version number for the file" (string, int64) [S6]. The client-library docs add: "This reflects every change made to the file on the server, even those not visible to the user." [S7] | Monotonic: **yes**. It is documented to reflect *every* change, so metadata-only changes (rename, sharing, starring) are expected to bump it too. That last point is an inference from the wording and is **NOT VERIFIED** by test. Increments are not documented as +1. |
| `headRevisionId` | "The ID of the file's head revision. This is currently only available for files with binary content in Google Drive." [S6] | JSON files uploaded as binary qualify. A new content upload creates a new head revision, so the ID changes on content change. That is inferred from the revisions model [S8] and is **NOT VERIFIED** by test. Metadata-only changes are not expected to change it. |
| `md5Checksum` | "The MD5 checksum for the content of the file. This is only applicable to files with binary content in Google Drive." [S6] | Content equality check only. It is identical for identical bytes, so it cannot detect a rewrite that produces the same bytes (which is harmless anyway). |
| `modifiedTime` | "The last time the file was modified by anyone" (RFC 3339 date-time) [S6]. Client docs: "setting modifiedTime will also update modifiedByMeTime" [S7]. | **Client-settable**, so it is not a trustworthy concurrency token. Precision: RFC 3339. Official docs do not state the sub-second precision. Millisecond precision (`...56.789Z`) is commonly observed but **NOT VERIFIED** officially. Also prone to clock and ordering ambiguity. |

### 1.3 Safest client-side pattern (no server CAS available)

1. **On load:** `files.get?fields=id,version,headRevisionId,md5Checksum,modifiedTime`, plus the content. Store `baseVersion`/`baseHeadRevisionId` with the in-memory month.
2. **Pre-write check:** immediately before saving, run `files.get?fields=version,headRevisionId,md5Checksum` again.
   - If `headRevisionId` (preferred for content) differs from the base, the file was changed elsewhere. **Abort and show a conflict UI**: download the remote copy, show a diff, and let the user choose keep mine / keep theirs / merge.
   - If only `version` differs while `headRevisionId` and `md5Checksum` are unchanged, it was a metadata-only change, which is safe to proceed.
3. **Write:** `files.update` (multipart). Request `fields=version,headRevisionId,md5Checksum` in the response. Optionally set `keepRevisionForever=true` (see 1.4).
4. **Post-write verification:**
   - Compare the returned `md5Checksum` against a locally computed MD5 of the uploaded bytes. Alternatively, re-download and deep-compare.
   - Record the new `headRevisionId` as the next base.
   - Optionally run `revisions.list` and check that the revision immediately preceding yours is the `baseHeadRevisionId`. If another revision sits between them, a concurrent write slipped in. Then recover that revision and flag a conflict. This revision-chain check is a design proposal and is **NOT VERIFIED** against a real account.
5. **Remaining race window:** another device can write between step 2's check and step 3's commit, which is typically a few hundred ms. This cannot be closed without server-side preconditions [S4][S5]. Mitigations:
   - Keep the window short (no awaits between check and write).
   - Use per-month files, so conflicts are scoped.
   - Use the step 4 revision-chain check plus revision retention to detect and recover after the fact.

### 1.4 Recovery via the Revisions API / `keepRevisionForever`

- **Retention for binary (blob) files:** "If not set, the revision will be automatically purged 30 days after newer content is uploaded." `keepForever` "can be set on a maximum of 200 revisions for a file" [S9]. Purgeable revisions are "typically preserved for 30 days, but can be purged earlier". A non-kept revision can be purged early once the file has 100 of them and a new one is uploaded. "The head revision is never auto-purged." [S8]
- **Download restriction:** the manage-revisions guide states "You can only download blob file content revisions marked as 'Keep Forever'" and "If you want to download a revision, make sure to set it to 'Keep Forever' first." [S8]. This means a non-pinned old revision may not be downloadable for restore. Whether you can set `keepForever` *after the fact* on an older revision and then download it is implied by the guide but **NOT VERIFIED** by test.
- `files.update?keepRevisionForever=true` sets `keepForever` on the new head revision. It is "only applicable to files with binary content", and "Only 200 revisions for the file can be kept forever. If the limit is reached, try deleting pinned revisions." [S2]. Pinned revisions count toward storage [S8].
- **Implication:**
  - Pinning every save will eventually hit the 200 cap.
  - A safer scheme is to pin the *pre-overwrite* revision only when a conflict or import/restore is about to replace it. Alternatively, write an explicit backup file before destructive operations, which is independent of revision rules.
  - Prune old pins (oldest-first, keeping well under 200).

---

## 2. Competitor feature patterns (behaviour only)

| App | (a) Monthly income/expense trend | (b) Budget vs actual, overspending | (c) Savings goals | (d) Rule-based insights |
|---|---|---|---|---|
| **YNAB** | "Income vs. Spending" gives a six-month snapshot on mobile. "Income v Expense" on web gives income by payee, expenses by category, monthly averages and net income [S10]. | Colour-coded Available column: green = funded/on track, yellow = underfunded, grey = zero. Optional progress bars beneath each category [S11]. | Targets with a donut/pie progress icon in the inspector, a green check when met, and "on track" status [S11]. | Spending Trends / Breakdown reports drill down from total to category to transaction [S10]. |
| **Monarch Money** | Cash-flow reports, plus a Monthly Progress Report / review [S12][S13]. | Overspent category shows a red negative remaining (e.g. -$65). Rollover formula: "Rollover (last month) + Planned − Actual = Remaining Rollover" [S14][S15]. | Save-up goals: target amount, target date and planned monthly contribution. Status is **on track / ahead / at risk / complete**, and needs a target date [S16]. | Average spending is drawn on category charts "so it's easy to see if this month is higher than usual". Year view adds year-to-date vs budget [S17]. |
| **Copilot Money** | When budgeting is off, the dashboard compares this month to last month with a dotted "ideal pace" line [S18]. | Bars: **green** = on pace, **yellow→orange** = on pace to exceed, **red** = over budget. Past months show green or red only [S19]. | NOT VERIFIED (not researched in depth). | Pace vs last month (dotted line = last month spread evenly) [S18]. Optional over-budget notification [S19]. |
| **Actual Budget** (open source) | Reports: NOT VERIFIED in detail. | Budgeted/Balance columns. Overspending is by default "automatically taken out of next month's To budget amount", with an opt-in "Rollover overspending" [S20]. | "By" templates divide "the remaining amount you need by the remaining number of months" (e.g. 10,000 by date → 833.33/mo). The feature is experimental [S21]. | NOT VERIFIED. |
| **Wallet by BudgetBakers** | Statistics: NOT VERIFIED in detail. | Budgets have amount, period and categories. Notifications alert when you overspend "or are close to it". Budget detail shows expected expenses and upcoming planned payments [S22]. | Goals: custom or suggested, can be paused [S23]. | Cash forecast after planned payments [S24]. |
| **Goodbudget** | NOT VERIFIED. | Envelope turns red when you spend more than it holds. Shows bold current balance plus budgeted amount [S25]. | NOT VERIFIED. | NOT VERIFIED. |

### Common deterministic patterns a simple tracker can adopt (no AI, no bank links)

1. **Per-category budget bar with a three-state status:**
   - within budget (blue/green)
   - "on pace to exceed", using a linear pace projection `spent / dayOfMonth × daysInMonth > budget` (amber)
   - over (red)

   Always add a **text label and icon** ("Over by ₹1,200"), not colour alone (see §4).
2. **Month vs previous month and vs trailing 3/6-month average**, per category and in total ("Food up 18% vs last month; ₹2,300 above your 6-month average"). Use thresholds (e.g. ≥10% and ≥₹500) to avoid noise.
3. **Income / expense / savings trend:** 6–12 month bars plus a savings-rate line (`(income − expense) / income`).
4. **Savings goals:** target, date and current amount.
   - `required/month = (target − saved) / monthsRemaining` (Actual's rule).
   - Status: **ahead / on track / at risk / complete** (Monarch's vocabulary), computed by comparing the actual average monthly contribution against the required amount.
5. **Optional rollover** of unspent or overspent amounts per category (Monarch, Copilot, Actual all offer it). Keep it opt-in because it complicates the math.
6. **Monthly review card** (top categories, biggest change, savings rate), modelled on Monarch's progress report.

---

## 3. Safe import / restore UX

- **WCAG 2.2 SC 3.3.4 Error Prevention (Legal, Financial, Data), Level AA** applies to financial data. Submissions must be **reversible, checked, or confirmed** [S26].
- **Staged flow:** select file → parse and **validate all errors in one pass** → **preview with counts** (e.g. "12 months found, 3 will overwrite existing, 1 invalid") → **diff of before/after** for overwrites → explicit confirm → commit → summary with **undo** [S27][S28].
- **All-or-nothing commit** is recommended for money data. Partial import should require explicit opt-in [S28].
- **Confirm dialogs:**
  - State the specific consequence and item.
  - Use action-specific labels ("Replace 3 months", "Cancel"), not Yes/No, and no default "Yes".
  - Don't overuse them.
  - Still provide undo [S29].
- **Keep the original until confirmed.**
  - Before overwriting, write a timestamped backup (or pin the head revision, §1.4) and only then replace.
  - Undo = restore from that backup.
  - If a full undo is not possible, say so before commit [S28].
- Precedent: Actual Budget exposes "Back up now" and data export from settings [S30].

---

## 4. Accessibility of financial charts

- **Text alternatives (SC 1.1.1 via WAI tutorial):** complex images need a short description plus a long description covering values and trends. For a chart with a data table, wrap them in `<figure>`/`<figcaption>`, because `aria-describedby` flattens tables to plain text. Make the long description visible to everyone [S31].
- **Use of Color (SC 1.4.1):** colour must not be the only means of conveying information. "Using color and pattern" (G111) is sufficient. A chart that conveys information by colour, with a text alternative that omits it, is failure F13 [S32].
- **Non-text Contrast (SC 1.4.11, AA):** graphical parts needed to understand content need **3:1 against adjacent colours**, and 2.999:1 fails.
  - Pie slices need distinguishable edges; borders can help.
  - Lines must contrast with the background.
  - Required gridlines count.
  - The default state, not hover, must meet it.
  - The requirement doesn't apply if the same info is in text labels/values [S33].
- **`prefers-reduced-motion`:** `reduce` indicates the user wants non-essential motion removed or reduced. Override animations in a later `@media (prefers-reduced-motion: reduce)` block [S34]. For charts, disable bar/line grow-in animations and number count-ups.
- **Target size:** SC 2.5.8 (AA) requires targets of at least **24×24 CSS px**, or spacing such that 24-px circles don't intersect. SC 2.5.5 (AAA) uses **44×44** and is recommended for important controls [S35].

---

## 5. CI

- **Official Playwright GitHub Actions workflow** (`.github/workflows/playwright.yml`) [S36]:
  - `actions/checkout@v6`, then `actions/setup-node@v6` with `node-version: lts/*`.
  - `npm ci`, then `npx playwright install --with-deps`, then `npx playwright test`.
  - Upload `playwright-report/` with `actions/upload-artifact@v5`, `if: ${{ !cancelled() }}`, `retention-days: 30`.
- **Caching:** "Caching browser binaries is not recommended, since the amount of time it takes to restore the cache is comparable to the time it takes to download the binaries". Linux OS dependencies "are not cacheable" [S37]. A container option exists (`mcr.microsoft.com/playwright:v<ver>-noble`) [S37].
- **Cost:** "The use of standard GitHub-hosted runners is free" in public repositories, and this usage does not reduce included minutes [S38].
- **Token scope:** classic PAT/OAuth scope `workflow` "Grants the ability to add and update GitHub Actions workflow files" [S39]. Without it, pushes are rejected with "refusing to allow a Personal Access Token to create or update workflow … without `workflow` scope" [S40]. With `gh`: `gh auth refresh -s workflow` (or `gh auth login -s workflow`). For fine-grained tokens, the "Workflows: write" permission is reported by the community, but GitHub docs were **NOT VERIFIED** for this.

---

## Recommendations for this app (priority: data safety, then user value)

1. **Conflict detection before every Drive write (P0-safety).**
   - Track `headRevisionId` + `md5Checksum` (and `version`) per file from load.
   - Re-fetch the metadata right before writing; abort to a conflict dialog on mismatch.
   - Verify `md5Checksum` after the write.
   - Do **not** use `modifiedTime` or `If-Match` as the guard (§1.1–1.2).
2. **Pre-destructive backups.** Before import, restore, or conflict-resolution overwrite:
   - Either set `keepForever` on the current head revision, or write a timestamped backup JSON.
   - Keep the pin count well below 200 and prune the oldest.
   - Don't pin every routine save (§1.4).
3. **Safe import/restore flow:** validate all → preview counts → per-month diff → explicit, specific confirm → all-or-nothing commit → undo from backup (§3, WCAG 3.3.4).
4. **Post-write revision-chain check** (optional, after #1). Detect a concurrent write that landed inside the race window, then surface it (§1.3 step 4). This is NOT VERIFIED and needs a real-account test.
5. **Budget vs actual per category** with the three-state status (within / on pace to exceed / over), with text plus icon and not colour alone (§2, §4).
6. **Trends:** 6–12 month income/expense/savings bars plus savings rate. Each chart gets an accessible data-table alternative and 3:1 graphical contrast (§4).
7. **Deterministic insights:** month-over-month and vs 3/6-month average per category, with noise thresholds (§2).
8. **Savings goals:** required/month = remaining ÷ months left, with status ahead / on track / at risk / complete (§2).
9. **Motion and touch:**
   - Honour `prefers-reduced-motion`.
   - Targets ≥24 px minimum, 44 px for primary actions (§4).
10. **CI:** use the official Playwright workflow without browser caching (§5). The token needs the `workflow` scope to push it. Never use real Drive data in CI; mock the Drive API.

---

## Sources

- S1: https://developers.google.com/workspace/drive/api/guides/v2-to-v3-reference
- S2: https://developers.google.com/workspace/drive/api/reference/rest/v3/files/update
- S3: https://developers.google.com/workspace/drive/api/guides/performance
- S4: https://discuss.google.dev/t/drive-api-v3-supported-if-match-contract-for-media-only-file-replacement/410305
- S5: https://github.com/pubkey/rxdb/pull/10325 (third-party; seen via search summary, not fetched directly)
- S6: https://developers.google.com/workspace/drive/api/reference/rest/v3/files
- S7: https://googleapis.dev/dotnet/Google.Apis.Drive.v3/latest/api/Google.Apis.Drive.v3.Data.File.html
- S8: https://developers.google.com/workspace/drive/api/guides/manage-revisions
- S9: https://developers.google.com/workspace/drive/api/reference/rest/v3/revisions
- S10: https://support.ynab.com/en_us/income-v-expense-Byu1BYWRq ; https://support.ynab.com/en_us/spending-trends-H1inlhzAc
- S11: https://support.ynab.com/en_us/colors-and-icons-in-your-plan-HJQv_XHko ; https://support.ynab.com/en_us/how-to-use-targets-rk5kkI9ks (via search summary)
- S12: https://help.monarch.com/hc/en-us/articles/4402543752468-Monthly-Progress-Report (via search summary)
- S13: https://www.nerdwallet.com/finance/learn/monarch-money-app-review (via search summary)
- S14: https://help.monarch.com/hc/en-us/articles/4411119762196-Rollover-Budgets (via search summary)
- S15: https://help.monarch.com/hc/en-us/articles/360048883631-Creating-Your-Budget-in-Monarch (via search summary)
- S16: https://help.monarch.com/hc/en-us/articles/44373182867476-Using-Save-Up-Goals (via search summary)
- S17: https://www.monarch.com/blog/november-product-update (via search summary)
- S18: https://help.copilot.money/en/articles/6282850-optional-budgeting (via search summary)
- S19: https://help.copilot.money/en/articles/9504513-categories-tab-overview
- S20: https://actualbudget.org/docs/budgeting/
- S21: https://actualbudget.org/docs/experimental/goal-templates
- S22: https://support.budgetbakers.com/hc/en-us/articles/7076953735314-Setup-Budgets (via search summary)
- S23: https://support.budgetbakers.com/hc/en-us/articles/7181571852690-Setting-up-Goals (via search summary)
- S24: https://budgetbakers.com/en/products/wallet/features/planned-payments/ (via search summary)
- S25: https://goodbudget.com/help/budgeting-with-goodbudget/how-much-left-in-envelope/ (via search summary)
- S26: https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html
- S27: https://phoenix.studio/blog/saas-import-export-ux-2026 (via search summary)
- S28: https://appmaster.io/blog/safe-bulk-imports-preview-validate-commit (via search summary)
- S29: https://www.nngroup.com/articles/confirmation-dialog/
- S30: https://actualbudget.org/docs/backup-restore/backup
- S31: https://www.w3.org/WAI/tutorials/images/complex/
- S32: https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html
- S33: https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html
- S34: https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion
- S35: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- S36: https://playwright.dev/docs/ci-intro
- S37: https://playwright.dev/docs/ci
- S38: https://docs.github.com/en/billing/concepts/product-billing/github-actions
- S39: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps
- S40: https://github.com/orgs/community/discussions/26254 (via search summary)
