# Competitor Analysis — Personal Finance and Salary Trackers

**Date:** 2026-12-27 · **Method:** live web research (official sites, help centres, pricing pages, third-party reviews). Every product claim links to a source listed at the end. **Verified** means the claim came from the vendor's own page or help centre, fetched on 2026-12-27. **Third-party** means it came from a review. **Opinion/inference** is this analyst's judgement. Prices change often. All prices are as seen on 2026-12-27.

> Caveat: many 2026 "reviews" are published by competing budgeting apps (Finny, Wally, Pocket Clear, Spendalyst, HarmonyBudget, Expanager, SpendCtrl). They are used only for weaknesses and are labelled as such. Only short quotes are used. No designs, screenshots or code were copied.

## 1. Baseline: what "This app" is

A static single-page web app with no backend. It stores one JSON file per month in the user's own Google Drive. All entry is manual. It has 8 sections (Income, Savings, Fixed, Semi-fixed, Variable, Unexpected, Next-month staging, Lending) and status-based totals (Paid/Pending/Delayed, Saved/Withdrawn). The dashboard shows Income, Expenses, Net Savings, Net Balance, Pending and Projected month-end. It also has a category chart with subcategory drill-down, a Loans & EMI panel (with a 40% EMI-burden flag), a comparison with the previous month only, due-soon alerts (≤ 3 days or overdue), a `master.json` template that seeds each new month, and Excel export. Absent (verified in `docs/engineering/FEATURE_INVENTORY.md` and `script.js`): search, import, per-category budgets, multi-month trends, tags, undo, payroll/tax logic, multi-user.

## 2. Product profiles

### 2.1 YNAB (You Need A Budget)
- **Target user / model:** People who want to actively plan every unit of income. Zero-based "give every dollar a job" method. **Verified** ([pricing][ynab-pricing])
- **Data entry:** Bank import via aggregators plus manual entry. Third-party reviews report imports going through MX/Plaid, with transactions taking up to about 3 days to appear ([Finny review][finny-ynab]).
- **Recurring:** Scheduled transactions appear in a collapsible section of the register and do not affect the plan until their date. You can edit one occurrence or all future ones. **Verified** ([scheduled transactions][ynab-sched])
- **Budgeting & goals:** Per-category "Targets" with behaviours such as "Set aside another…" vs "Refill up to…". Status shows green (on track) or yellow (needs attention). An "Underfunded" helper funds categories using targets and scheduled transactions. **Verified** ([targets][ynab-targets], [underfunded][ynab-underfunded])
- **Reporting:** A "Reflect" area with Spending Breakdown, Spending Trends, Net Worth and Income v Expense, which shows monthly averages and net income. Reflection data can be exported. Money assigned to a savings category is not counted as an expense until it is spent. **Verified** ([income v expense][ynab-ive], [export reflection][ynab-export])
- **Privacy:** Cloud-hosted, synced across devices. **Verified** ([pricing][ynab-pricing])
- **Pricing (seen 2026-12-27):** US$14.99/month or US$109/year. 34-day free trial with no card when signing up directly. One subscription can be shared with up to 6 people. **Verified** ([pricing][ynab-pricing])
- **Platforms:** Web, iOS, Android, watchOS. **Verified** ([pricing][ynab-pricing])
- **Strengths:** The method is coherent, and targets give clear "on track" feedback. *Opinion*
- **Weaknesses:** A steep learning curve (reviewers report 2–4 weeks). Price criticism after the 2024 increase. No mixed currencies in one budget. Third-party ([Finny][finny-ynab], [Independent App Reviews][iar-ynab])

### 2.2 Monarch Money
- **Target user / model:** US households wanting an all-in-one view: tracking plus budgeting plus planning. Category or group budgets. **Verified/Third-party** ([pricing][monarch-pricing])
- **Data entry:** Bank sync through Plaid, MX or Finicity. Reviewers say manual-first use is "limited and awkward". Third-party ([WalletGrower][walletgrower], [Pocket Clear][pocketclear-monarch])
- **Recurring:** A recurring list and calendar view. Colour codes show paid as expected, paid at a different amount, or missed. A "Recurring 2.0" beta tracks paid, upcoming and overdue items per month. **Verified** ([recurring help][monarch-recurring], [Recurring 2.0][monarch-rec2])
- **Goals:** Rebuilt in June 2026. There are "Save up" goals (emergency fund, vacation) and "Pay down" goals (debt). A planned monthly contribution appears as a budget line. **Verified** ([goals][monarch-goals])
- **Pricing (seen 2026-12-27):** Core costs US$99.99/year or US$14.99/month. Plus costs US$199.99/year and adds forecasting. The headline offers a free first week. **Verified** ([pricing][monarch-pricing])
- **Platforms:** Web, iOS, Android. **Verified** ([pricing][monarch-pricing])
- **Privacy:** Cloud service with aggregator connections. *Inference* (implied by the sync model)
- **Weaknesses:** Sync breakage at smaller institutions, no live support, US-centric. An experienced user still asks for undo on budget changes. Third-party ([Forbes Advisor][forbes-monarch], [WalletGrower][walletgrower], [Marriage Kids and Money][mkm-monarch])

### 2.3 Copilot Money
- **Target user / model:** Apple-ecosystem users who want automatic, polished tracking. Category budgets and a total budget. **Verified** ([home][copilot])
- **Data entry:** Bank connections to "16,000+" institutions. Automatic categorisation, with an assistant that suggests budget rebalancing but "never acts without your approval". **Verified** ([home][copilot])
- **Recurring:** A subscriptions view shows recurring charges and what is left to pay this month. **Verified** ([home][copilot])
- **Other:** Custom categories with colours and emoji, tags (e.g. a trip), investments and net worth. **Verified** ([home][copilot])
- **Privacy:** Says data is encrypted, not sold, and not used to train external AI models. **Verified** ([home][copilot])
- **Pricing (seen 2026-12-27):** The homepage shows US$9/month or US$109/year, as a single plan. Reviews from 2026 quote other figures (US$13/month or US$95/year, US$18/month or US$119/year), so pricing is in flux. **Verified** (homepage) / Third-party ([Finny][finny-copilot])
- **Platforms:** iPhone, iPad, Mac, Web. No Android app. **Verified** ([home][copilot]); Android gap per third-party ([Pocket Clear][pocketclear-copilot])
- **Weaknesses:** No Android app. Manual entry is "not a first-class workflow". Users report no UI to manage categorisation rules. Third-party ([Finny][finny-copilot], [Pocket Clear][pocketclear-copilot])

### 2.4 Wallet by BudgetBakers
- **Target user / model:** Tracking-first, with optional budgets. Aimed at individuals and families. **Verified** ([product][wallet-product])
- **Data entry:** Manual entry and imports on the free tier. Bank sync covers 15,000+ institutions on Premium. Third-party ([MakerStack][makerstack-wallet]); the free Premium trial is triggered by e.g. adding a 4th account or connecting a bank. **Verified** ([help: Premium][wallet-premium])
- **Budgets:** Category spending limits with alerts as you approach them. Multiple budget types. **Verified** ([features][wallet-features])
- **Recurring:** "Planned Payments" turns existing payments into future ones, suggests recurring payments it detects, and shows the expected balance after upcoming payments. **Verified** ([planned payments][wallet-planned])
- **Pricing:** Premium comes as Monthly, Yearly or Lifetime plans with identical features. The official help centre gives no prices. Third-party listings conflict: from US$5.99/month, with lifetime at US$29.99 or US$49.99. The help centre was **Verified**. The /pricing URL returned 404 when fetched. Prices are third-party ([Bilt][bilt-wallet], [MakerStack][makerstack-wallet]).
- **Platforms:** Web app plus mobile apps. **Verified** ([features][wallet-features], [App Store][wallet-appstore])

### 2.5 Money Manager (Realbyte)
- **Target user / model:** Fast manual daily logging. Uses double-entry bookkeeping for assets such as savings, insurance, loans and real estate. **Verified** ([home][realbyte])
- **Features:** Weekly and monthly totals, per-category monthly budgets, a calendar view, charts, asset trend graphs, filtering and receipt photos. **Verified** ([home][realbyte])
- **Recurring:** "Repeat" on the date field, plus installments split across months (e.g. a 3-month plan on a purchase). **Verified** ([repeat help][realbyte-repeat])
- **Privacy / data ownership:** Data is stored only on the device. Backup goes to iCloud/Dropbox (iOS) or automatic Google Drive backup (Android). The help centre warns that Excel export "isn't a backup" and recommends the native backup file instead. **Verified** ([backup][realbyte-backup], [Excel import][realbyte-import])
- **Pricing:** The free version has ads. A "Remove Ads" iOS app costs US$5.99. A sync service costs US$2.49/month or US$19.99/year. Reports conflict on whether Premium is a one-time purchase or a subscription. Third-party ([Monavio][monavio], [BridgingApps][bridgingapps])
- **Weaknesses:** Users ask for budget carry-over and a newer design. The "PC Manager" only works over the same Wi-Fi while the phone stays open. Third-party ([Monavio][monavio], [Laya][laya])

### 2.6 Actual Budget (open source)
- **Target user / model:** Privacy-minded users who are comfortable self-hosting. Envelope budgeting ("budget only money you have"). **Verified** ([home][actual])
- **Privacy:** Local-first, works offline, optional end-to-end encryption. Sync uses a self-hosted server. MIT licence. **Verified** ([home][actual], [GitHub][actual-gh])
- **Data entry:** Manual entry. Import of QIF, OFX, QFX, CAMT.053 and CSV. Optional bank sync via GoCardless (EU/UK) or SimpleFIN (US/CA). **Verified** ([home][actual])
- **Recurring:** "Schedules" can auto-post or wait for approval. They have a configurable "upcoming" window and match manual entries within ±2 days and ±7.5% of the amount. **Verified** ([schedules][actual-schedules])
- **Goals:** Budget templates written in category notes (e.g. `#template 72.99`, `#goal 500`), now being moved into a form-based "Budget Automation" UI. **Verified** ([templates][actual-templates], [automation][actual-automation])
- **Reporting:** Net worth, cash flow, a custom report builder, undo/redo. **Verified** ([home][actual])
- **Backup:** "Export data" from Settings at any time. **Verified** ([backup][actual-backup])
- **Pricing:** Free. You host it yourself or pay a third party such as PikaPods. **Verified** ([home][actual])
- **Weaknesses:** Self-hosting is a barrier for non-technical users. *Opinion*

### 2.7 Goodbudget (additional — manual envelope budgeting)
- **Model:** Digital envelopes, manual-first. The free plan has 10 regular plus 10 more envelopes, 1 account, 2 devices, 1 year of history and debt tracking. **Verified** ([signup][goodbudget])
- **Premium:** US$10/month or US$80/year (third-party, consistent across sources). Adds unlimited envelopes, 7 years of history and US bank sync. Third-party ([Moneycrashers][moneycrashers-gb], [budgetingapps.org][bao-gb])
- **Relevance:** Shows that a manual-entry product can stand on its own. Its "annual expenses and goals" envelopes match this app's Savings targets. *Opinion*

### 2.8 axio (formerly Walnut) — India
- **Model:** An Android app that reads bank/card SMS to build a spending timeline automatically. It also has budgets, bill reminders, tags and notes, receipt photos, search by amount, tag or note, and expense splitting. Third-party ([SpendCtrl][spendctrl], [Play listing][axio-play])
- **Business model:** Free and ad-free, but it earns money from credit products (pay-later EMIs, personal loans, FDs). The operator is an RBI-registered NBFC, which Amazon acquired in 2025. Data is stored on the operator's servers. Third-party ([SpendCtrl][spendctrl], [Spenco][spenco])
- **Weaknesses:** Lending products now dominate the app. Users report broken auto-categorisation and SMS detection, and there is no multi-device sync. Android only, because iOS blocks SMS reading. Third-party (competitor-published: [SpendCtrl][spendctrl], [Spenco][spenco])

### 2.9 ET Money — India (brief)
ET Money is now primarily an investment (mutual fund/SIP) app. A 2026 roundup still describes SMS-based expense logging. Automatic tracking has historically been Android-only because iOS blocks SMS access. Users complain about paywalls. Third-party ([Play listing][etmoney-play], [Money Decoded][moneydecoded], [Quora answer][etmoney-quora]). *Inference:* the expense tracker is secondary to selling investments and is not a close analogue.

## 3. Feature comparison matrix

Legend: **Has / Partial / No / ?** (? = not documented on public pages checked). The "This app" column was verified against `FEATURE_INVENTORY.md` and `script.js`.

| Capability | YNAB | Monarch | Copilot | Wallet | Money Mgr | Actual | Goodbudget | axio | **This app** |
|---|---|---|---|---|---|---|---|---|---|
| Manual entry first-class | Has | Partial | Partial | Has | Has | Has | Has | Partial | **Has** |
| Bank sync / SMS auto-capture | Has | Has | Has | Has (Prem.) | No | Partial (EU/US) | Has (US, Prem.) | Has (SMS) | **No** (by design) |
| File import (CSV/OFX/Excel) | ? | ? | ? | Has | Has (Excel/TSV) | Has | ? | No | **No** |
| Export | Has (reports) | ? | ? | ? | Has (Excel) | Has | ? | ? | **Has** (xlsx) |
| User owns raw data file | No | No | No | No | Has (on device) | Has | No | No | **Has** (Drive JSON) |
| Per-category budget limits | Has | Has | Has | Has | Has | Has | Has | Has | **No** |
| Savings goals / targets | Has | Has | ? | Has | ? | Has | Has | ? | **Partial** (Target Amount in Savings) |
| Debt / loan tracking | Partial | Has | ? | ? | Has | Partial | Has | ? | **Has** (EMI panel) |
| Recurring / scheduled items | Has | Has | Has | Has | Has | Has | ? | Has (bills) | **Partial** (master template, carry-over) |
| Bill due reminders | Partial | Has | Has | Has | ? | Partial | ? | Has | **Has** (in-app only) |
| Paid / upcoming / overdue status | Partial | Has | Partial | Has | ? | Has | ? | ? | **Has** |
| Category breakdown chart | Has | Has | Has | Has | Has | Has | ? | Has | **Has** |
| Multi-month trend reports | Has | Has | ? | Has | Has | Has | ? | ? | **No** (previous month only) |
| Income vs expense report | Has | Has | ? | ? | Has | Has | ? | ? | **Partial** (single month) |
| Projected / forecast balance | Partial | Has (Plus) | ? | Has | ? | ? | ? | ? | **Has** (month-end) |
| Search / filter transactions | Has | Has | Has | Has | Has | Has | ? | Has | **No** |
| Tags / labels | ? | ? | Has | ? | ? | ? | ? | Has | **No** (has subcategory) |
| Lending / IOU tracking | No | ? | ? | ? | ? | No | ? | Has (splits) | **Has** |
| Undo | ? | No (requested) | ? | ? | ? | Has | ? | ? | **Partial** (Discard reloads saved copy) |
| Multi-user / sharing | Has | Has | Has | Has (Prem.) | No | Has | Has | No | **No** |
| Works offline | ? | No | No | ? | Has | Has | ? | ? | **No** (needs Drive) |
| Free | No | No | No | Partial | Partial | Has | Partial | Has | **Has** |
| India / INR focus | No | No | No | Partial | Partial | Partial | No | Has | **Has** |

## 4. Concepts worth adapting

Each idea below fits a static, manual-entry, Drive-JSON app with no backend, no bank links and no paid APIs. Complexity is a rough estimate. **Opinion/inference** except for the "who does it" column, which is linked.

| # | Concept | User benefit | Who does it (source) | Complexity | Risk |
|---|---|---|---|---|---|
| 1 | **Per-category monthly budget vs actual.** An optional limit per category (stored in `master.json` so it carries forward), with progress bars and an "approaching limit" state | Answers "am I overspending on X?", the core question every competitor answers | Wallet ([features][wallet-features]), Money Manager ([home][realbyte]), YNAB targets ([targets][ynab-targets]) | Medium | Schema change. Must be optional and backward-compatible with old month files. Rounding of percentages |
| 2 | **Multi-month trend view.** Read the last N month files (already one-file-per-month) and chart income, expenses, savings rate and net per month | Shows direction over time. Today only the previous month is compared | YNAB Spending Trends / Income v Expense ([help][ynab-ive]), Actual cash-flow report ([home][actual]) | Medium | More Drive reads (latency, rate limits). Missing months must show as gaps, not zeros |
| 3 | **Recurring-bill checklist with paid / paid-different / missed states.** Flag rows whose paid amount differs from the master template amount, and list this month's fixed items as due, paid or overdue | Catches silent price changes and missed bills. Builds on existing due alerts | Monarch colour states ([recurring][monarch-recurring]), Wallet planned payments ([planned][wallet-planned]), Copilot "left to pay" ([home][copilot]) | Low–Medium | The comparison rule (which template row matches) must be unambiguous. Matching by row id/name only |
| 4 | **Search and filter across the loaded month** (by name, category, status, amount range) | Fast lookup on mobile as rows grow | axio search by amount/tag/note ([SpendCtrl][spendctrl]), Money Manager filtering ([home][realbyte]) | Low | Very low. Read-only |
| 5 | **Savings goals with on-track status.** Use the existing Target Amount plus an optional target date to show a needed-per-month figure and an on-track or behind state | Turns a static target into actionable guidance | YNAB targets green/yellow ([targets][ynab-targets]), Monarch save-up goals ([goals][monarch-goals]) | Medium | Needs a cross-month cumulative sum (depends on #2). Date arithmetic and month boundaries |
| 6 | **Full JSON backup / restore bundle** (download all month files plus master as one archive, and re-import) distinct from the Excel export | Recovery if Drive files are damaged. Excel is lossy for round-tripping | Realbyte warns that Excel export isn't a backup ([backup][realbyte-backup]), Actual "Export data" ([backup][actual-backup]) | Medium | Restore must validate the schema and never silently overwrite. Needs a confirm and diff step |
| 7 | **Undo last edit (session-level)** | Mobile inline editing is error-prone. Discard currently reverts everything | Actual undo/redo ([home][actual]). Monarch users request it ([MKM][mkm-monarch]) | Low–Medium | Must integrate with the dirty-state and save flags |
| 8 | **Upcoming-window setting for alerts** (3/7/14 days) | Users paid on different cycles want a longer horizon | Actual's configurable upcoming length ([schedules][actual-schedules]) | Low | Low |
| 9 | **Savings excluded from "expense"** (already done) **plus an explicit savings-rate KPI** | Matches YNAB's treatment of savings ([help][ynab-ive]) and makes savings rate visible | YNAB ([help][ynab-ive]) | Low | Formula must be documented. Choose income received vs expected and state which |

## 5. Concepts that do NOT fit

| Concept | Seen in | Why not |
|---|---|---|
| Bank account aggregation (Plaid/MX/GoCardless) | YNAB, Monarch, Copilot, Wallet ([refs above]) | Needs a server, paid aggregator contracts and credential handling. Indian coverage is weak or absent. It would break the "your data stays in your Drive" model. Sync reliability is the top complaint even for paid apps ([Forbes][forbes-monarch]) |
| SMS-reading auto-capture | axio, ET Money ([SpendCtrl][spendctrl]) | Impossible from a web page. Android-only even for native apps. Heavy privacy implications |
| AI categorisation or assistant | Copilot ([home][copilot]) | Needs paid LLM/ML APIs and sending financial data to a third party. Category entry is already manual and the volume is small |
| Investments / net-worth with live prices | Copilot, Monarch | Needs market-data APIs. Outside the salary-tracking scope |
| Multi-user household sharing | YNAB, Monarch, Goodbudget | Drive folder sharing already exists outside the app. Building in-app roles adds auth complexity |
| Credit products / lending marketplace | axio ([Spenco][spenco]) | A conflict of interest. Not a feature users of a private tracker want |
| Automatic payroll/tax computation | (none of the above) | No authoritative rules are implemented. Inventing statutory logic is prohibited. This would need a separate, sourced specification |
| Full envelope/zero-based method | YNAB, Goodbudget, Actual | Reviewers cite the learning curve as the main reason people quit ([IAR][iar-ynab]). This app's status-based model is simpler. Budgets (#1) give most of the benefit without a methodology change |

## 6. Key takeaways (Opinion)
1. This app's **data-ownership model** (a plain JSON file per month in the user's own Drive, free, no aggregator) is a real differentiator. Only Actual (self-hosted) and Money Manager (on-device) are comparable.
2. Its biggest functional gaps against every competitor are **per-category budgets**, **multi-month trends** and **search**. All three are achievable client-side.
3. Its **lending/IOU and EMI-burden** features are rarer among the products studied. Keep them prominent.
4. Recurring-bill **state tracking** (paid at a different amount, missed) is a low-cost upgrade that builds on the existing master template and due alerts.

## 7. Sources (all accessed 2026-12-27)

[ynab-pricing]: https://www.ynab.com/pricing
[ynab-sched]: https://support.ynab.com/en_us/scheduled-transactions-a-guide-BygrAIFA9
[ynab-targets]: https://support.ynab.com/en_us/how-to-use-targets-rk5kkI9ks
[ynab-underfunded]: https://support.ynab.com/en_us/underfunded-a-guide-BJwPhQO09
[ynab-ive]: https://support.ynab.com/en_us/income-v-expense-Byu1BYWRq
[ynab-export]: https://support.ynab.com/en_us/how-to-export-reflection-data-Bykou09
[finny-ynab]: https://getfinny.app/blog/ynab-review-2026
[iar-ynab]: https://independent-app-reviews.org/reviews/ynab-review/
[monarch-pricing]: https://www.monarch.com/pricing
[monarch-recurring]: https://help.monarch.com/hc/en-us/articles/4890751141908-Tracking-Recurring-Expenses-and-Bills
[monarch-rec2]: https://help.monarch.com/hc/en-us/articles/56439150723732-Using-Recurring-2-0-Beta
[monarch-goals]: https://help.monarch.com/hc/en-us/articles/44373110771860-Goals-in-Monarch
[forbes-monarch]: https://www.forbes.com/advisor/banking/monarch-budget-app-review/
[walletgrower]: https://walletgrower.com/blog/monarch-money-review-2026
[pocketclear-monarch]: https://pocketclear.app/blog/monarch-money-review-2026.html
[mkm-monarch]: https://marriagekidsandmoney.com/monarch-money-review/
[copilot]: https://copilot.money/
[finny-copilot]: https://getfinny.app/blog/copilot-money-review-2026
[pocketclear-copilot]: https://pocketclear.app/blog/copilot-money-review-2026.html
[wallet-product]: https://budgetbakers.com/en/products/wallet/
[wallet-features]: https://budgetbakers.com/en/products/wallet/features/
[wallet-planned]: https://budgetbakers.com/en/products/wallet/features/planned-payments/
[wallet-premium]: https://support.budgetbakers.com/hc/en-us/articles/7151349344018-Everything-about-Premium
[wallet-appstore]: https://apps.apple.com/us/app/wallet-daily-budget-profit/id1032467659
[bilt-wallet]: https://bilt.me/apps/wallet-by-budgetbakers
[makerstack-wallet]: https://makerstack.co/reviews/wallet-by-budgetbakers-review/
[realbyte]: https://realbyteapps.com/
[realbyte-repeat]: https://help.realbyteapps.com/hc/en-us/articles/360046668993-How-to-set-up-a-repeat-schedule-installment
[realbyte-backup]: https://help.realbyteapps.com/hc/en-us/articles/360043020434-How-to-backup-and-restore-data
[realbyte-import]: https://help.realbyteapps.com/hc/en-us/articles/360043223253-How-to-import-bulk-data-by-Excel-file
[monavio]: https://monavio.app/blog/alternativa-a-money-manager/
[bridgingapps]: https://search.bridgingapps.org/apps/money-manager-expense-budget
[laya]: https://www.laya.finance/guides/money-manager-app-review
[actual]: https://actualbudget.org/
[actual-gh]: https://github.com/actualbudget/actual
[actual-schedules]: https://actualbudget.org/docs/schedules
[actual-backup]: https://actualbudget.org/docs/backup-restore/backup
[actual-templates]: https://actualbudget.org/docs/experimental/goal-templates/
[actual-automation]: https://actualbudget.org/docs/experimental/budget-automation/
[goodbudget]: https://goodbudget.com/signup
[moneycrashers-gb]: https://www.moneycrashers.com/goodbudget-review
[bao-gb]: https://budgetingapps.org/apps/goodbudget
[spendctrl]: https://spendctrl.com/guides/axio-walnut-alternative
[spenco]: https://spenco.ai/blogs/walnut-app-what-happened-alternative/
[axio-play]: https://play.google.com/store/apps/details?id=com.daamitt.walnut.app&hl=en_IN
[etmoney-play]: https://play.google.com/store/apps/details?id=com.smartspends
[moneydecoded]: https://themoneydecoded.com/blog/best-expense-tracking-apps
[etmoney-quora]: https://www.quora.com/Is-the-Money-Manager-Expense-tracker-feature-not-available-in-their-ET-Money-iOS-version

| # | Title | URL | Type |
|---|---|---|---|
| 1 | YNAB Pricing | https://www.ynab.com/pricing | Official (fetched) |
| 2 | YNAB — Scheduled Transactions guide | https://support.ynab.com/en_us/scheduled-transactions-a-guide-BygrAIFA9 | Help centre (search summary) |
| 3 | YNAB — How to Use Targets | https://support.ynab.com/en_us/how-to-use-targets-rk5kkI9ks | Help centre (search summary) |
| 4 | YNAB — Underfunded guide | https://support.ynab.com/en_us/underfunded-a-guide-BJwPhQO09 | Help centre (search summary) |
| 5 | YNAB — Income v Expense | https://support.ynab.com/en_us/income-v-expense-Byu1BYWRq | Help centre (search summary) |
| 6 | YNAB — Export Reflection Data | https://support.ynab.com/en_us/how-to-export-reflection-data-Bykou09 | Help centre (search summary) |
| 7 | Finny — YNAB Review 2026 | https://getfinny.app/blog/ynab-review-2026 | Review (competitor-published) |
| 8 | Independent App Reviews — YNAB | https://independent-app-reviews.org/reviews/ynab-review/ | Review |
| 9 | Monarch Pricing | https://www.monarch.com/pricing | Official (fetched) |
| 10 | Monarch — Tracking Recurring Expenses | https://help.monarch.com/hc/en-us/articles/4890751141908-Tracking-Recurring-Expenses-and-Bills | Help centre |
| 11 | Monarch — Recurring 2.0 (Beta) | https://help.monarch.com/hc/en-us/articles/56439150723732-Using-Recurring-2-0-Beta | Help centre |
| 12 | Monarch — Goals | https://help.monarch.com/hc/en-us/articles/44373110771860-Goals-in-Monarch | Help centre |
| 13 | Forbes Advisor — Monarch review | https://www.forbes.com/advisor/banking/monarch-budget-app-review/ | Review |
| 14 | WalletGrower — Monarch review 2026 | https://walletgrower.com/blog/monarch-money-review-2026 | Review |
| 15 | Pocket Clear — Monarch review | https://pocketclear.app/blog/monarch-money-review-2026.html | Review (competitor-published) |
| 16 | Marriage Kids and Money — Monarch review | https://marriagekidsandmoney.com/monarch-money-review/ | Review |
| 17 | Copilot Money homepage | https://copilot.money/ | Official (fetched) |
| 18 | Finny — Copilot review 2026 | https://getfinny.app/blog/copilot-money-review-2026 | Review (competitor-published) |
| 19 | Pocket Clear — Copilot review | https://pocketclear.app/blog/copilot-money-review-2026.html | Review (competitor-published) |
| 20 | BudgetBakers — Wallet product | https://budgetbakers.com/en/products/wallet/ | Official |
| 21 | BudgetBakers — Wallet features | https://budgetbakers.com/en/products/wallet/features/ | Official (fetched) |
| 22 | BudgetBakers — Planned Payments | https://budgetbakers.com/en/products/wallet/features/planned-payments/ | Official (fetched) |
| 23 | Wallet Help — Everything about Premium | https://support.budgetbakers.com/hc/en-us/articles/7151349344018-Everything-about-Premium | Help centre |
| 24 | Wallet — App Store listing | https://apps.apple.com/us/app/wallet-daily-budget-profit/id1032467659 | Store |
| 25 | Bilt — Wallet pricing | https://bilt.me/apps/wallet-by-budgetbakers | Third-party |
| 26 | MakerStack — Wallet review | https://makerstack.co/reviews/wallet-by-budgetbakers-review/ | Review |
| 27 | Realbyte homepage | https://realbyteapps.com/ | Official (fetched) |
| 28 | Realbyte — Repeat schedule & installment | https://help.realbyteapps.com/hc/en-us/articles/360046668993-How-to-set-up-a-repeat-schedule-installment | Help centre |
| 29 | Realbyte — Backup and restore | https://help.realbyteapps.com/hc/en-us/articles/360043020434-How-to-backup-and-restore-data | Help centre |
| 30 | Realbyte — Import bulk data by Excel | https://help.realbyteapps.com/hc/en-us/articles/360043223253-How-to-import-bulk-data-by-Excel-file | Help centre |
| 31 | Monavio — Money Manager alternative/pricing | https://monavio.app/blog/alternativa-a-money-manager/ | Review (competitor-published) |
| 32 | BridgingApps — Money Manager | https://search.bridgingapps.org/apps/money-manager-expense-budget | Review |
| 33 | Laya — Money Manager review | https://www.laya.finance/guides/money-manager-app-review | Review |
| 34 | Actual Budget homepage | https://actualbudget.org/ | Official (fetched) |
| 35 | Actual Budget GitHub | https://github.com/actualbudget/actual | Official (fetched) |
| 36 | Actual — Schedules | https://actualbudget.org/docs/schedules | Docs (fetched) |
| 37 | Actual — Backup | https://actualbudget.org/docs/backup-restore/backup | Docs (fetched) |
| 38 | Actual — Budget Templates | https://actualbudget.org/docs/experimental/goal-templates/ | Docs |
| 39 | Actual — Budget Automation | https://actualbudget.org/docs/experimental/budget-automation/ | Docs |
| 40 | Goodbudget — Sign up / plans | https://goodbudget.com/signup | Official |
| 41 | Moneycrashers — Goodbudget review | https://www.moneycrashers.com/goodbudget-review | Review |
| 42 | budgetingapps.org — Goodbudget | https://budgetingapps.org/apps/goodbudget | Review |
| 43 | SpendCtrl — axio/Walnut alternative | https://spendctrl.com/guides/axio-walnut-alternative | Review (competitor-published) |
| 44 | Spenco — What happened to Walnut | https://spenco.ai/blogs/walnut-app-what-happened-alternative/ | Review (competitor-published) |
| 45 | axio — Google Play | https://play.google.com/store/apps/details?id=com.daamitt.walnut.app&hl=en_IN | Store |
| 46 | ET Money — Google Play | https://play.google.com/store/apps/details?id=com.smartspends | Store |
| 47 | The Money Decoded — expense apps 2026 | https://themoneydecoded.com/blog/best-expense-tracking-apps | Review |
| 48 | Quora — ET Money iOS expense tracker | https://www.quora.com/Is-the-Money-Manager-Expense-tracker-feature-not-available-in-their-ET-Money-iOS-version | Public discussion |

**Fetch notes:** `https://budgetbakers.com/pricing/` returned HTTP 404. Pages marked "fetched" were retrieved directly. The others were seen through search-result summaries of the named page and were not individually re-fetched. Claims from those should be spot-checked before they are relied on for pricing. The Actual docs landing page (`/docs/`) contained no feature detail, so the specific docs pages above were used instead.
