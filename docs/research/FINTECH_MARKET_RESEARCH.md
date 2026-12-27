# Fintech Market and UX Research

Date of research: 2026-12-27. Method: web search plus page fetches. Every claim links to a source. Labels used:

- **Verified**: a page I fetched says so, or the official source's own page says so.
- **Verified (search summary)**: the claim comes from a search-engine summary of the linked page, and I could not fetch the page myself (403 errors, Reddit blocked). Treat these with slightly less confidence.
- **Opinion/inference**: my reading, or a commentator's view.

**Access limits:** reddit.com could not be reached by either search or fetch, so I could not read r/personalfinanceindia or r/ynab threads directly. User complaints come from Hacker News threads I fetched, a published coded analysis of App Store reviews, forum posts, and secondary summaries of Reddit, labelled as such. The Monarch help centre, TechnoFino, J.D. Power and GummySearch returned 403 or 500 errors.

---

## 1. What users value in personal finance apps (2025–2026)

- **Reliability and trust count for more than features.** A coded analysis of 1,586 one- and two-star App Store reviews across nine budgeting apps found these primary complaints: bank sync broken 21%, workflow mismatch or confusion 20%, **bugs, crashes and data loss 18%**, pricing and paywalls 14%, **a redesign that made things worse 12%**, billing and support 11%, and "fell behind / too much upkeep" only 1%. **Verified** ([CashJot](https://www.cashjot.com/blog/why-budgeting-apps-fail)). Caveat: the author sells a manual-entry tracker, and quiet drop-off does not show up in reviews. *Opinion:* for a personal app, "never lose or corrupt my data" and "don't break my workflow" are the top requirements.
- **Privacy-first and local-first tools are a recognised niche.** Actual Budget describes itself as "a local-first personal finance app" (MIT licence), with sync as an optional extra. **Verified** ([GitHub](https://github.com/actualbudget/actual)). A March 2026 Ask HN post asked how to manage finances "without sending sensitive data to third parties" and called the local options either "too manual" or hard to set up. One reply warns that browser-only storage needs regular backups. **Verified** ([HN 47388256](https://news.ycombinator.com/item?id=47388256)).
- **In banking apps, J.D. Power's 2025 study scores navigation, speed, visual appeal and information/content.** It also reports that security perception (MFA) drives satisfaction. **Verified (search summary)**; the page returned 403 ([J.D. Power](https://www.jdpower.com/business/press-releases/2025-us-banking-and-credit-card-mobile-app-satisfaction-studies)).
- **The paid apps compete on automation.** Copilot's selling points are recurring and subscription detection and ML categorisation. Monarch offers a cash-flow view and forecasting. **Verified (search summary)** ([Forbes Advisor on Copilot](https://www.forbes.com/advisor/banking/copilot-budget-app-review/), [Monarch: Creating your budget](https://help.monarch.com/hc/en-us/articles/360048883631-Creating-Your-Budget-in-Monarch)). *Opinion:* automation depends on bank aggregation, which is out of scope here. Manual-first apps compete on speed of entry, clarity and data ownership.

## 2. Salary-management workflows (India)

- **Monthly recurring outflows in India are mostly mandate-driven.** UPI AutoPay covers subscriptions, utility bills, insurance, mutual funds and **loan/EMI repayments**. Banks must send a **pre-debit notification**. Users can pause or cancel mandates, **except in the Loan/EMI category**. **Verified (search summary)** of NPCI documents ([NPCI AutoPay](https://www.npci.org.in/product/autopay), [UPI Consolidated Circular](https://www.npci.org.in/uploads/UPI_Consolidated_Circular_0641e910f7.pdf)).
- **Scale of UPI:** NPCI publishes monthly statistics. Searches report about 24.7 billion UPI transactions in November 2026. **Verified (search summary)** ([NPCI UPI statistics](https://www.npci.org.in/product/upi/product-statistics)). *Inference:* daily spending in India is many small UPI payments, so logging each one by hand is the hardest part. Grouped "daily expenses" rows, as this app uses, are a pragmatic choice.
- **SIPs are a mainstream monthly outflow.** AMFI reports SIP contributions of about ₹32,000 crore a month in 2026 and about 10 crore contributing SIP accounts. **Verified (search summary)** ([AMFI](https://www.amfiindia.com/mutual-fund)). *Inference:* many salaried users treat the SIP as a fixed "savings" outflow, paid on a set date right after salary credit.
- **RBI guidance describes a pay-yourself-first cycle.** RBI's FAME booklet says "set aside a portion of your income BEFORE you spend anything". It also recommends comparing the budget with actual spending to see where you overspent. NCFE's handbook gives "Saving = Income – Expenditure". **Verified (search summary)** ([RBI FAME 2024](https://www.rbi.org.in/commonman/images/FAME202426022024.pdf), [NCFE handbook](https://ncfe.org.in/wp-content/uploads/2024/10/FE-Handbook-for-New-Entrants-at-Workplace.pdf)).
- **Loan disclosures:** for EMI-based personal loans, RBI requires lenders to state, at least quarterly, the principal and interest recovered so far, the EMI, the **number of EMIs left**, and the APR. **Verified (search summary)** ([RBI notification](https://www.rbi.org.in/commonman/english/Scripts/Notification.aspx?Id=1572), [Vinod Kothari analysis](https://vinodkothari.com/2024/04/fair-lending-rbi-bars-several-practices/)). I found **no RBI source for a "40% EMI-to-income" limit**. *Inference:* the app's 40% EMI-burden flag is a common lender rule of thumb, not a statutory rule, and the UI should say so.
- **Many Indian "free" trackers are tied to lenders.** RBI's digital-lending rules tell lending apps to stay away from contacts, call logs, files and media. **Verified** ([RBI Digital Lending Guidelines 2022](https://rbidocs.rbi.org.in/rdocs/notification/PDFs/GUIDELINESDIGITALLENDINGD5C35A71D8124A0E92AEB940A7D25BB3.PDF)). Commentators say several Indian trackers push loans or need broad SMS access. **Opinion** from vendor blogs ([Pocket Advisor](https://www.pocketadvisor.in/news/best-expense-tracker-apps-india)). *Inference:* "no SMS reading, no lender, data stays in your own Drive" is a real point of difference.

## 3. Expense-tracking UX

- **Fast entry matters most.** On HN, people asking for budgeting features want logging "in seconds", a number pad ready on open, and default categories. **Verified** ([HN 22899748](https://news.ycombinator.com/item?id=22899748)). Other commenters say manual entry has value of its own: friction is "a nice incentive to buy less stuff". **Verified, Opinion** ([HN 42602900](https://news.ycombinator.com/item?id=42602900)).
- **Mobile amount fields** should use `type="text" inputmode="decimal"` rather than `type="number"`. `type="number"` brings spinner arrows that scrolling can change by accident, plus accessibility quirks. Use a font size of at least 16px so iOS does not zoom on focus. **Verified (search summary)** ([CSS-Tricks](https://css-tricks.com/better-form-inputs-for-better-mobile-user-experiences/)).
- **Recurring items:** Wallet has "planned payments" with reminders. Money Manager compares category budgets with actual spending. Monarch confirms detected recurring items and shows them on a calendar. **Verified (search summary)** ([CHOICE on Wallet](https://www.choice.com.au/products/money/financial-planning-and-investing/creating-a-budget/budgetbakers-wallet-budget-money-manager), [CHOICE on Money Manager](https://www.choice.com.au/products/money/financial-planning-and-investing/creating-a-budget/realbyte-money-manager)).
- **Categorisation:** messy payee names and one-line "Amazon"-style purchases spoil category totals. People want split transactions and item-level detail. **Verified** ([HN 42602900](https://news.ycombinator.com/item?id=42602900)).
- **Data loss is a common complaint.** One forum summary reports that uninstalling a popular Indian tracker deleted all its data. **Verified (search summary)**; the forum returned 403 ([TechnoFino thread](https://technofino.in/community/threads/please-suggest-good-app-to-track-expenses.4583/)).

## 4. Dashboard design

- **Keep dashboards for at-a-glance information.** "Dashboards are focused on a single task: communicating critical information." Operational dashboards (act now) differ from analytical ones (decide later). **Verified** ([NN/G, Laubheimer](https://www.nngroup.com/articles/dashboards-preattentive/)).
- **KPI tiles:** use clear, large numbers without decorative imagery, and put the precise values in tooltips or detail views. **Verified (search summary)** ([NN/G, Complex apps](https://www.nngroup.com/articles/complex-application-design/)). Guide attention to critical values without flooding the user with alerts. **Verified (search summary)** ([NN/G, Alert fatigue](https://www.nngroup.com/videos/alert-fatigue-user-interfaces/)).
- **Progressive disclosure:** show the few most important items first and advanced material on request. Stick to two disclosure levels at most, because "what appears first signals importance". **Verified (search summary)** ([NN/G, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)).
- *Inference for a salary app:* above the fold you need what needs action (due/overdue), how much is left this month, and the headline income, spent and saved figures. Comparisons, loans and category detail can sit lower.

## 5. Budgeting and savings features

- **Zero-based / envelope budgeting:** YNAB's method is "Give every dollar a job". You assign only money you already have, and overspending is covered by moving money from another category. **Verified (search summary)** ([YNAB guide](https://www.ynab.com/guide/where-does-my-money-go)). Actual Budget follows the same envelope model. **Verified** ([GitHub](https://github.com/actualbudget/actual)).
- **Simpler alternative:** Monarch's default "Flex" budgeting splits spending into **Fixed, Non-monthly and Flex** buckets. You budget one total for Flex instead of a limit per category. Initial targets come from your six-month averages. **Verified (search summary)**; the help page returned 403 ([Monarch Flex Budgeting](https://help.monarch.com/hc/en-us/articles/32125337244052-Using-Flex-Budgeting)). *Inference:* this maps closely onto this app's Fixed / Semi-fixed / Variable sections.
- **Non-monthly ("true") expenses and sinking funds:** "money you gradually set aside to cover specific non-monthly expenses". Divide the cost by the months until it is due, e.g. $840 a year of insurance becomes $70 a month. **Verified** ([YNAB sinking funds](https://www.ynab.com/blog/what-is-a-sinking-fund)). Indian examples are annual insurance premiums, school fees and vehicle insurance.
- **Budget vs actual** is basic budgeting in RBI's own financial-literacy material. **Verified (search summary)** ([RBI FAME](https://www.rbi.org.in/commonman/images/FAME202426022024.pdf)).
- **Goal progress:** J.D. Power's retirement-app research says users stay engaged with tools that help them "visualize progress" on savings goals. **Verified (search summary)** ([J.D. Power 2025](https://www.jdpower.com/business/resources/what-makes-great-retirement-plan-app-jd-powers-2025-findings)).
- **Strict methods drive some users away.** "Rigid methods" and workflow mismatch account for 20% of negative reviews. **Verified** ([CashJot](https://www.cashjot.com/blog/why-budgeting-apps-fail)). *Opinion:* simple targets per section suit this app better than full envelope accounting.

## 6. Financial data visualisation

- **Position and length are read most accurately.** Bar, line and scatter charts are reliable. Pie, donut, treemap and radial gauge charts are "generally not recommended" for quick comparisons. Avoid 3D. Do not encode magnitude with colour; use colour only as a secondary grouping cue (about 8% of men have colour blindness). **Verified** ([NN/G](https://www.nngroup.com/articles/dashboards-preattentive/)).
- **Counterpoint:** Kosara's research found donuts no worse than pies. It also found pies can beat *stacked* bars for part-to-whole reading. **Verified (search summary)** ([Observable](https://old.observablehq.com/blog/truth-about-pie-charts)). *Opinion:* a sorted horizontal bar list with values and percentages printed is the safest choice for spending by category.
- **Avoid dual-axis charts** (e.g. income line on one axis, savings-rate % on another): "The scales of dual axis charts are arbitrary and can therefore (deliberately) mislead". Use side-by-side or indexed charts instead. **Verified** ([Datawrapper](https://www.datawrapper.de/blog/dualaxis)); the ONS says the same ([ONS Digital](https://digitalblog.ons.gov.uk/2019/07/03/dueling-with-axis-the-problems-with-dual-axis-charts/)).
- **Accessible charts:** a complex image needs a short description plus a long one, ideally a real `<table>` of the values. `aria-describedby` flattens tables into a single paragraph, so it is a poor vehicle for one. **Verified (search summary)** ([W3C WAI Complex Images](https://www.w3.org/WAI/tutorials/images/complex/)).
- *Inference for trends:* a multi-month line or column chart of income, spent and saved should keep one unit per axis. Savings rate % belongs in its own small chart or as labels.

## 7. Accessibility: WCAG 2.2

WCAG 2.2 became a W3C Recommendation in October 2023. It adds nine success criteria and removes 4.1.1 Parsing. **Verified** ([W3C What's New](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)).

| SC (level) | Requirement | Relevance to this app |
|---|---|---|
| 2.4.11 Focus Not Obscured (Minimum) (AA) | A focused component must not be *entirely* hidden by author content such as sticky headers or footers. The fix is technique C43 (`scroll-padding`); failure F110 covers this case. | **Applies.** The app has a sticky header and a fixed-bottom "Unsaved changes" sync bar. |
| 2.4.13 Focus Appearance (AAA) | Focus indicator at least 2px, with 3:1 contrast between states | Optional. The app has a 2px `:focus-visible` outline. |
| 2.5.7 Dragging Movements (AA) | Any drag action needs a single-pointer alternative | N/A: no drag interactions found in the code |
| 2.5.8 Target Size (Minimum) (AA) | Targets at least 24×24 CSS px, or enough spacing around them | **Applies.** The app uses 44px controls and 38px small buttons. |
| 3.2.6 Consistent Help (A) | Help mechanisms that repeat must appear in the same relative order | Applies only if help links are added |
| 3.3.7 Redundant Entry (A) | Within one process, data the user already entered must be auto-filled or selectable. Browser autocomplete does not count. | **Applies** to the add-entry form and carry-over |
| 3.3.8 Accessible Authentication (Minimum) (AA) | No cognitive test for login, unless an alternative exists. OAuth third-party login is listed as an example that passes. | **Satisfied** by Google sign-in |

Sources: **Verified** ([2.4.11 Understanding](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html), [2.5.8 Understanding](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [3.3.7 Understanding](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html), [3.3.8 Understanding](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html)).

## 8. Common user complaints and feature requests

Reddit was unreachable, so I list secondary summaries of Reddit separately.

1. **Data loss, bugs and disruptive redesigns:** together about 30% of negative reviews. **Verified** ([CashJot](https://www.cashjot.com/blog/why-budgeting-apps-fail)).
2. **Subscription price rises:** a ChooseFI user said "at $109 plus tax I just couldn't bring myself to do it as a manual import user". A summary of the r/ynab "Alternatives?" thread describes it as driven by price rises. **Verified (search summary)** ([ChooseFI forum](https://choosefi.com/forums/spending-smarter/i-finally-ditched-ynab), [CostBench](https://costbench.com/software/personal-finance/ynab/)).
3. **Logging friction and habit loss:** blog summaries of r/personalfinanceindia and other subreddits say the main complaint is "I stopped using it", along with forced bank linking and over-complex apps. They quote advice like "Start with excel". **Verified (search summary), secondary, vendor-written** ([Hunter Vault](https://huntervault.app/blog/best-expense-tracker-app-reddit/), [GummySearch](https://gummysearch.com/tools/best-products/expense-tracking-app)).
4. **Privacy and bank-credential worries:** "Do not trust Plaid or services that use it…". **Verified** ([HN 42602900](https://news.ycombinator.com/item?id=42602900)).
5. **Requested features:** rollover budgets, forecasts from recurring items, historical trends by category and period, multi-currency, split and shared expenses, and export. **Verified** ([HN 22899748](https://news.ycombinator.com/item?id=22899748)).
6. **Locked export and paid sync:** Wallet keeps data export and automatic web sync behind Premium. **Verified (search summary)** ([CHOICE](https://www.choice.com.au/products/money/financial-planning-and-investing/creating-a-budget/budgetbakers-wallet-budget-money-manager)).

---

## Implications for this app

Status comes from reading `docs/engineering/FEATURE_INVENTORY.md`, `README.md`, `script.js` and `styles.css`.

| # | Finding | Status | Evidence in app | User benefit / realistic proposal |
|---|---|---|---|---|
| 1 | Data integrity is the top retention factor | **HAS** | Conflict warning on save (FT-07), discard (FT-08), unload guard (FT-09), validated master editor (FT-25), idempotent carry-over (FT-22) | Keep it as the top priority. Any redesign must not disrupt the workflow (12% of complaints). |
| 2 | Local-first / own-your-data | **HAS** | JSON stored in the user's own Drive, no backend | Say so in the UI ("Your data stays in your Google Drive; no SMS, no bank access"). |
| 3 | Backup and recovery | **PARTLY** | Excel export (FT-24); no JSON download or import ("import" listed as absent) | Add a "Download month JSON" and "Restore from JSON file" option, done in the browser. Low risk. |
| 4 | Fast mobile entry with `inputmode="decimal"` and 16px inputs | **HAS** | `inputmode="decimal"` in cells and the add form; 16px inputs on mobile | None needed. Optional: remember the last-used category in the add form (3.3.7 spirit). |
| 5 | Recurring items | **PARTLY** | master.json template copies recurring rows into each new month (FT-06, FT-13) | Already the right model. Could add a "mark all fixed bills Paid" bulk action. |
| 6 | Due-date reminders (cf. AutoPay pre-debit notices) | **HAS** | Due-soon alerts, ≤3 days or overdue (FT-21) | None needed. |
| 7 | Dashboard puts action items first | **HAS** | Due alerts, then KPI cards, then breakdown, chart, loans, comparison | Make sure "money left this month" is the first figure seen (Net Balance / Projected). |
| 8 | Category chart: sorted bars with printed values | **HAS** | `categoryChartHtml`: sorted horizontal bars, top 7 + Other, amount and % as text, expandable subcategories | Matches NN/G guidance, and the values are text, so it is screen-reader accessible. Keep it; do not switch to a pie or donut. |
| 9 | Budget vs actual per section or category | **LACKS** (savings only) | Savings has a Target Amount (`savingsTarget`); expense sections have no limits | Add an optional monthly limit per expense section (Fixed / Semi-fixed / Variable / Unexpected) stored in the month JSON, with actual-vs-limit bars. Flex-style and low complexity. |
| 10 | Savings rate as its own KPI | **PARTLY** | "Spent + Saved vs Income" (`usedPct`) and savings-vs-target (`savingsPct`) | Show Net Saved ÷ Income Received. It derives from existing totals, so there is no new data. |
| 11 | Multi-month trends | **PARTLY** | Previous month only (FT-20) | A 6–12 month income/spent/saved column chart would read existing Drive files (more API calls, so load them lazily). One unit per axis; no dual axis. Include a table alternative. |
| 12 | Non-monthly expenses / sinking funds | **PARTLY** | Savings rows with targets can serve this purpose; Next Month staging exists | Document the "sinking fund as a savings row with target" pattern, or add a "monthly amount = target ÷ months left" helper. Medium value. |
| 13 | Search across entries | **LACKS** | Listed as absent in the inventory; DataTables `searching:false` | A simple filter box per section in the current month is cheap. Searching across months needs many Drive reads, so defer it. |
| 14 | EMI disclosures (EMIs left, principal outstanding) | **PARTLY** | Loans panel: EMI, principal remaining, % repaid, weighted rate, EMI burden (FT-19) | An "EMIs remaining" field would match RBI's disclosure items. Label the 40% threshold as a "common lender guideline, not an RBI rule". |
| 15 | WCAG 2.4.11 Focus Not Obscured | **PARTLY / risk** | Fixed bottom sync bar (z-index 200) and sticky header; `#app` has `padding-bottom:110px` but no `scroll-padding` | Add `html{scroll-padding-top:<header>;scroll-padding-bottom:<sync bar>}` (technique C43) and test by tabbing through the last table rows while the bar is visible. |
| 16 | WCAG 2.5.8 Target Size | **HAS** | `--control-h:44px`; `.btn-sm` 38px | None needed. Audit icon-only and delete buttons in dense tables. |
| 17 | WCAG 3.3.7 Redundant Entry | **PARTLY** | Carry-over pre-fills next month; master sync copies rows; add form has a few presets | Pre-fill category/subcategory options from existing rows (already done for selects) and keep values after a validation error. |
| 18 | WCAG 3.3.8 Accessible Authentication | **HAS** | Google OAuth sign-in (FT-01) | None needed. |
| 19 | Chart text alternative | **HAS** | Bars are HTML with text values; progress bars `role="presentation"` with the % shown as text | Keep this pattern for any future trend chart, using a visible or toggleable data table. |
| 20 | Out of scope (privacy and complexity) | — | — | SMS parsing, bank aggregation (Account Aggregator), ML categorisation and forecasts with Monte Carlo all need servers, third parties or speculative AI. Do not add. |

**Shortlist** (high value, low risk, fits a static app with Drive JSON): #10 savings-rate KPI, #9 optional section limits, #3 JSON backup/restore, #15 scroll-padding fix, #13 per-section filter, #14 label clarification. Larger items for approval: #11 multi-month trend, #12 sinking-fund helper.

---

## Sources

All accessed 2026-12-27. Marked (fetched) where I read the page directly; the rest are search-result summaries.

1. CashJot, "Why People Quit Budgeting Apps: What 1,586 Reviews Reveal": https://www.cashjot.com/blog/why-budgeting-apps-fail (fetched)
2. Actual Budget GitHub README: https://github.com/actualbudget/actual (fetched)
3. Hacker News, "Ask HN: How do you handle personal finance without giving data to third parties?": https://news.ycombinator.com/item?id=47388256 (fetched)
4. Hacker News, "Ask HN: Spending Tracking Tools": https://news.ycombinator.com/item?id=42602900 (fetched)
5. Hacker News, "Ask HN: I'm building budgeting app. What features would you look for?": https://news.ycombinator.com/item?id=22899748 (fetched)
6. NN/G, "Dashboards: Making Charts and Graphs Easier to Understand": https://www.nngroup.com/articles/dashboards-preattentive/ (fetched)
7. NN/G, "Progressive Disclosure": https://www.nngroup.com/articles/progressive-disclosure/
8. NN/G, "8 Design Guidelines for Complex Applications": https://www.nngroup.com/articles/complex-application-design/
9. NN/G, "Alert Fatigue in User Interfaces" (video): https://www.nngroup.com/videos/alert-fatigue-user-interfaces/
10. Datawrapper, "Why not to use two axes, and what to use instead": https://www.datawrapper.de/blog/dualaxis (fetched)
11. ONS Digital, "Dueling with axis": https://digitalblog.ons.gov.uk/2019/07/03/dueling-with-axis-the-problems-with-dual-axis-charts/
12. Observable (Kosara), "Everything you think you know about pie charts is wrong": https://old.observablehq.com/blog/truth-about-pie-charts
13. W3C WAI, "What's New in WCAG 2.2": https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ (fetched)
14. W3C, Understanding SC 2.4.11: https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html
15. W3C, Understanding SC 2.5.8: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
16. W3C, Understanding SC 3.3.7: https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html (fetched)
17. W3C, Understanding SC 3.3.8: https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html (fetched)
18. W3C WAI, "Complex Images" tutorial: https://www.w3.org/WAI/tutorials/images/complex/
19. YNAB, "What Are Sinking Funds": https://www.ynab.com/blog/what-is-a-sinking-fund (fetched)
20. YNAB, "Where Did My Money Go?": https://www.ynab.com/guide/where-does-my-money-go
21. Monarch Help, "Using Flex Budgeting": https://help.monarch.com/hc/en-us/articles/32125337244052-Using-Flex-Budgeting (fetch returned 403)
22. Monarch Help, "Creating Your Budget in Monarch": https://help.monarch.com/hc/en-us/articles/360048883631-Creating-Your-Budget-in-Monarch
23. Forbes Advisor, "Is Copilot Money Budget App Worth It?": https://www.forbes.com/advisor/banking/copilot-budget-app-review/
24. CHOICE, BudgetBakers Wallet review: https://www.choice.com.au/products/money/financial-planning-and-investing/creating-a-budget/budgetbakers-wallet-budget-money-manager
25. CHOICE, Realbyte Money Manager review: https://www.choice.com.au/products/money/financial-planning-and-investing/creating-a-budget/realbyte-money-manager
26. NPCI, UPI Product Statistics: https://www.npci.org.in/product/upi/product-statistics
27. NPCI, UPI AutoPay: https://www.npci.org.in/product/autopay
28. NPCI, UPI Consolidated Circular: https://www.npci.org.in/uploads/UPI_Consolidated_Circular_0641e910f7.pdf
29. AMFI, Mutual fund / SIP data: https://www.amfiindia.com/mutual-fund
30. RBI, Financial Awareness Messages (FAME) 2024: https://www.rbi.org.in/commonman/images/FAME202426022024.pdf
31. NCFE, Financial Education Handbook for New Entrants at Workplace: https://ncfe.org.in/wp-content/uploads/2024/10/FE-Handbook-for-New-Entrants-at-Workplace.pdf
32. RBI, Guidelines on Digital Lending (2022): https://rbidocs.rbi.org.in/rdocs/notification/PDFs/GUIDELINESDIGITALLENDINGD5C35A71D8124A0E92AEB940A7D25BB3.PDF
33. RBI, notification on EMI-based floating-rate loans: https://www.rbi.org.in/commonman/english/Scripts/Notification.aspx?Id=1572
34. Vinod Kothari Consultants, "Fair Lending: RBI bars several practices": https://vinodkothari.com/2024/04/fair-lending-rbi-bars-several-practices/
35. J.D. Power, 2025 U.S. Banking and Credit Card Mobile App Satisfaction Studies: https://www.jdpower.com/business/press-releases/2025-us-banking-and-credit-card-mobile-app-satisfaction-studies (fetch returned 403)
36. J.D. Power, "What Makes a Great Retirement Plan App? 2025 Findings": https://www.jdpower.com/business/resources/what-makes-great-retirement-plan-app-jd-powers-2025-findings
37. CSS-Tricks, "Better Form Inputs for Better Mobile User Experiences": https://css-tricks.com/better-form-inputs-for-better-mobile-user-experiences/
38. ChooseFI Forums, "I finally ditched YNAB": https://choosefi.com/forums/spending-smarter/i-finally-ditched-ynab
39. CostBench, YNAB pricing history: https://costbench.com/software/personal-finance/ynab/
40. Hunter Vault blog, "Best Expense Tracker App: What Reddit Recommends": https://huntervault.app/blog/best-expense-tracker-app-reddit/ (vendor-written)
41. GummySearch, Expense Tracking App reviews from Reddit: https://gummysearch.com/tools/best-products/expense-tracking-app (fetch returned 500)
42. Pocket Advisor, "Best Expense Tracker Apps India": https://www.pocketadvisor.in/news/best-expense-tracker-apps-india (vendor-written)
43. TechnoFino, "Please suggest good app to track expenses": https://technofino.in/community/threads/please-suggest-good-app-to-track-expenses.4583/ (fetch returned 403)
