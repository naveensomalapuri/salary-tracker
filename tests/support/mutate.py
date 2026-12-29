#!/usr/bin/env python3
"""Mutation check: reverts each safety guard in script.js on its own (in a temp copy)
and confirms at least one unit or desktop E2E test fails. Run from the repo root:
    python3 tests/support/mutate.py
"""
import json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = open(os.path.join(ROOT, 'script.js'), encoding='utf-8').read()

MUTANTS = {
 'loadJsonData stale':        ("    if (isStale(seq)) return false;   // month switched while loading", "    if (false) return false;   //"),
 'after-search stale':        ("    const files = newestFirst(await driveList(q));\n    if (isStale(seq)) return false;\n\n    prevMonth", "    const files = newestFirst(await driveList(q));\n\n    prevMonth"),
 'createFromMaster stale':    ("    if (isStale(seq)) return false;   // month changed while downloading", "    if (false) return false;   //"),
 'create lock':               ("    while (creatingFiles.has(name)) {", "    while (false) {"),
 'same-month no-op':          ("pickerMonth.month === currentMonth.month && pickerMonth.year === currentMonth.year", "false"),
 'single-flight':             ("  if (loadInFlight && loadInFlight.seq === loadSeq) return loadInFlight.promise;", ""),
 'applyMonth loadSeq++':      ("  loadSeq++;   // abandon any load still running for the old month", ""),
 'signOut loadSeq++':         ("  loadSeq++;\n  accessToken=null;", "  accessToken=null;"),
 'discard loadSeq++':         ("  loadSeq++;   // abandon any load / carry-over", "  //"),
 'save stale guard':          ("    if (isStale(seq)) { showToast('Month changed — nothing was saved','error'); return; }", ""),
 'upload stale':              ("  const result = await driveUploadJson(fileId, buildPayload(), name);\n  if (isStale(seq)) return;", "  const result = await driveUploadJson(fileId, buildPayload(), name);"),
 'changeSeq guard':           ("  if (changeSeq === editsAtStart) {", "  if (true) {"),
 'carry-over unsaved path':   ("    if (hasChanges || monthMoved) {\n      pendingCarrySource =", "    if (monthMoved) {\n      pendingCarrySource ="),
 'backdrop -> No':            ("if(e.target===el && e.detail <= 1) dismissModal(el.id);", "if(e.target===el && e.detail <= 1) closeModal(el.id);"),
 'strict amount regex':       ("  if (!isMoneyText(value)) return 'Please enter a valid number';", ""),
 'exact toPaise':             ("  const frac = (m[3] || '').padEnd(3, '0');", "  return Math.round(toNum(v)*100) || 0;\n  const frac = (m[3] || '').padEnd(3, '0');"),
 'calendar date check':       ("(dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) ? dt : null", "dt"),
 'max amount':                ("  if (toPaise(value) > MAX_AMOUNT * 100)", "  if (false)"),
 'loan in paise':             ("|| toPaise(r.totalLoanAmount) > 0));", "|| toNum(r.totalLoanAmount) > 0));"),
 'null section tolerated':    ("    if (obj[k] == null) continue;", "    if (obj[k] === undefined) continue;"),
 'discard unlinks first':     ("  currentFileId = null; currentFileModified = null; currentFileRev = null;\n  resetData(); setFileStatus(false); switchTab(currentTab);\n  if (hadFile)", "  if (hadFile)"),
 'carry captured pre-upload': ("  if (carry && pendingCarrySource === carry && carry.seq === seq) {", "  if (pendingCarrySource && pendingCarrySource.seq === seq) { const carry = pendingCarrySource;"),
 'deferred carry marking':    ("  if (carry && pendingCarrySource === carry && carry.seq === seq) {", "  if (false) {"),
 'id for id-less staged rows':("    let id = ok(r._id) ? r._id : 'nextmonth_h'", "    let id = true ? r._id : 'nextmonth_h'"),
 'inline sub-paisa reject':   ("  if (toNum(value) > 0 && toPaise(value) === 0) return", "  if (false) return"),
 'DataTables element binding':("      if (!table || !table.isConnected) return;\n      if (typeof $ === 'undefined' || !$.fn.DataTable) return;   // library failed to load: plain table still works\n      if ($.fn.DataTable.isDataTable(table)) $(table).DataTable().destroy();\n      registerTableFilter();\n      $(table).DataTable({",
                               "      if (typeof $ === 'undefined' || !$.fn.DataTable) return;\n      if ($.fn.DataTable.isDataTable('#dataTable')) $('#dataTable').DataTable().destroy();\n      registerTableFilter();\n      $('#dataTable').DataTable({"),
 # V2 safety guards
 'V2 save conflict check':    ("      if (fileChangedSince(remote, currentFileRev, currentFileModified)) {", "      if (false) {"),
 'V2 plan conflict check':    ("    if (fileChangedSince(remote, planFile.rev, planFile.modified)) {", "    if (false) {"),
 'V2 plan never duplicated':  ("    if (existing.length) {", "    if (false) {"),
 'V2 carry source check':     ("    if (!remote || fileChangedSince(remote, c.rev, c.modified)) {", "    if (false) {"),
 'V2 carry no blind write':   ("    if (!remote || fileChangedSince(remote, c.rev, c.modified)) {", "    if (remote && fileChangedSince(remote, c.rev, c.modified)) {"),
 'V2 carry version first':    ("    const meta = await driveGetFileMeta(files[0].id, name);\n    const prev = { id: files[0].id, name, label: `${MONTHS[prevM]} ${prevY}`,\n                   rev: revOf(meta), modified: meta.modifiedTime || null,\n                   data: JSON.parse(await driveDownloadText(files[0].id, name)) };",
                               "    const prev = { id: files[0].id, name, label: `${MONTHS[prevM]} ${prevY}`,\n                   data: JSON.parse(await driveDownloadText(files[0].id, name)) };\n    const meta = await driveGetFileMeta(files[0].id, name); prev.rev = revOf(meta); prev.modified = meta.modifiedTime || null;"),
 'V2 carry month moved':      ("    if (hasChanges || monthMoved) {", "    if (hasChanges) {"),
 'V2 plan editor outdated':   ("  if (planEditGen === planGen) return false;\n  refill();", "  return false;\n  refill();"),
 'V2 sign-out clears plan':   ("  resetData();\n  resetPlanState();", "  resetData();"),
 'V2 newest plan load wins':  ("      if (my !== planLoadSeq) return;\n      const problem = planShapeError(obj);", "      const problem = planShapeError(obj);"),
 'V2 plan write base check':  ("    if (base.loading || base.gen !== planGen || planState === 'loading')", "    if (false)"),
 'V2 plan write epoch':       ("    if (base.epoch !== planEpoch) throw new Error('Signed out');", ""),
 'V2 history newest wins':    ("  const stale = () => my !== historySeq || history.key !== key;", "  const stale = () => history.key !== key;"),
 'V2 stable goal ids':        ("    for (let k = 2; seen.has(id); k++) id = stem + '_d' + k;", ""),
 'V2 carry check first':      ("    if (!hasChanges) {\n      const remote = await driveGetFileMeta(currentFileId, getFileName());", "    if (false) {\n      const remote = await driveGetFileMeta(currentFileId, getFileName());"),
 'A-1 ties half away':        ("  if ((num % d) * 2n >= d) q += 1n;", "  if ((num % d) * 2n > d) q += 1n;"),
 'A-2 exactly 40 is Within':  ("  return BigInt(n) * 100n > BigInt(d) * BigInt(EMI_GUIDELINE_PCT);", "  return BigInt(n) * 100n >= BigInt(d) * BigInt(EMI_GUIDELINE_PCT);"),
 'V2 restore stale guard':    ("  if (!c || c.seq !== loadSeq || c.fileId !== currentFileId) {", "  if (!c) {"),
 'V2 month extras kept':      ("{ ...monthExtras, _version:1", "{ _version:1"),
 'V2 master queue':           ("  const run = masterQueue.then(fn, fn);", "  const run = fn();"),
 'V2 account mismatch':       ("      if (email && email !== signedInEmail) {", "      if (false) {"),
 'V2 headRevision compare':   ("  if (knownRev && knownRev.headRevisionId && remote.headRevisionId) return remote.headRevisionId !== knownRev.headRevisionId;", ""),
 'CERT-ARCH-1 release tables': ("function releaseTables(c) {\n  if (!c", "function releaseTables(c) {\n  return;\n  if (!c"),
 'CERT-FIN-1 exact 10 %':      ("changeAtLeast(t.expPaid, p.expPaid, 10)", "Math.abs((t.expPaid - p.expPaid) / Math.abs(p.expPaid) * 100) >= 10"),
 'CERT-FIN-4 Uncategorized':   ("String(r.category ?? '').trim() || 'Uncategorized';   // as on the dashboard", "String(r.category ?? '').trim();   //"),
 'CERT-REC-2 names first':     ("  list.forEach(a => { const k = accountKey(a.name); if (k && !m.has(k)) m.set(k, a); });\n  list.forEach(a => (a.aliases || [])", "  list.forEach(a => [a.name, ...(a.aliases || [])]"),
 'CERT-SEC-1 null proto':      ("byName: Object.create(null), byMode: Object.create(null)", "byName: {}, byMode: {}"),
 'CERT-SEC-2 clear DOM':       ("  resetPlanState();\n  clearSessionDom();", "  resetPlanState();"),
 'CERT-DRIVE-1 401':           ("if (r && r.status === 401) { showSessionExpired(); return r; }", ""),
 'CERT-DRIVE-3 received':      ("      if (received.has(src._id)) { alreadyReceived++; return; }", ""),
 'CERT-FUNC-01 unique ids':    ("      _id: uniqueId(", "      _id: ("),
 'CERT-FUNC-02 2nd click':     ("'confirmModalYes').addEventListener('click', e => { if (e.detail > 1) return;", "'confirmModalYes').addEventListener('click', e => {"),
 'CERT-FIN-3 big warning':     ("  if (bigAmounts) warnings.push(", "  if (false) warnings.push("),
 'CERT-A1 bar above dialog':    ("ch.inert = !!top && ch.id !== 'sessionBar';", "ch.inert = !!top;"),
 'CERT-A3 free suffix': ('while (taken.has(`${id}_${m}`) || used.has(`${id}_${m}`)) m++;', ''),
 'CERT-A4 hash not position': ('stableRowHash([r.source, r.amount,', 'stableRowHash([Math.random(), r.source, r.amount,'),
 'CERT-A5 clear dialog bodies': ("    const el = document.getElementById(id); if (el) el.innerHTML = '';   // built from your figures", "    //"),
 'CERT-A7 follow-up focus':     ("(!active || active === document.body) ? lastFocusReturn : active", "active"),
 'CERT-A9 no focus steal':      ("if (btn && (!active || active === document.body)) btn.focus", "if (btn) btn.focus"),
 'CERT-A8 plan newest':         ("const files = newestFirst(await driveList(planQuery()));", "const files = (await driveList(planQuery()));"),
 'CERT-N2 copy of settled id': ('[...rows.filter(r => r && !staged(r)), ...rows.filter(r => r && staged(r))]', 'rows.filter(r => r)'),
 'CERT-FR1 same ids as page':  ("    canonicalNextmonthIds(prevData.nextmonth || []);   // the same ids the page gives these rows\n", ""),
 'CERT-FR2 sticky warning':     ("  if (!sticky && type !== 'error' && now < stickyUntil) {", "  if (false) {"),
 'CERT-N3 clear follow-up':     ("    if (keep) lastFocusReturn = null;\n", ""),
}

# MUT_ONLY=substring runs just the mutants whose name contains it (e.g. MUT_ONLY=CERT-)
if os.environ.get('MUT_ONLY'):
    MUTANTS = {k: v for k, v in MUTANTS.items() if os.environ['MUT_ONLY'] in k}

tmp = tempfile.mkdtemp(prefix='st-mut-')
for f in ['package.json', 'playwright.config.mjs', 'index.html', 'styles.css']:
    shutil.copy(os.path.join(ROOT, f), tmp)
shutil.copytree(os.path.join(ROOT, 'tests'), os.path.join(tmp, 'tests'))
os.symlink(os.path.join(ROOT, 'node_modules'), os.path.join(tmp, 'node_modules'))

missed = 0
import random
MUT_PORT = int(os.environ.get('MUT_PORT', random.randint(20000, 29999)))
for name, (a, b) in MUTANTS.items():
    if SRC.count(a) != 1:
        print(f'STALE    {name}: pattern not found exactly once — update this script'); missed += 1; continue
    open(os.path.join(tmp, 'script.js'), 'w', encoding='utf-8').write(SRC.replace(a, b))
    u = subprocess.run("node --test 'tests/unit/**/*.test.mjs'", shell=True, cwd=tmp, capture_output=True, text=True).stdout
    # own port per run so a concurrent Playwright run can never serve this mutant (or vice versa)
    env = dict(os.environ, PORT=str(MUT_PORT))
    # CERT-FUNC-05 is a known-slow timing check (test.fail) whose outcome depends on machine
    # load, so it is left out here: it must never decide a kill (independent re-review).
    # JSON reporter: count Playwright's own verdict ("unexpected"), not ✘ glyphs — an expected
    # failure (test.fail) that starts passing is unexpected too, and a retry-pass is reported as
    # flaky rather than a kill (CERT-ARCH-5). The names of the failing tests are printed as evidence.
    e = subprocess.run('npx playwright test --project=desktop-chromium --retries=0 --grep-invert CERT-FUNC-05 --reporter=json', shell=True, cwd=tmp, capture_output=True, text=True, env=env).stdout
    try:
        rep = json.loads(e[e.index('{'):])
    except ValueError:
        print(f'ERROR    {name}: Playwright did not run\n{e[-600:]}'); missed += 1; continue
    # a test that only TIMED OUT is not counted as a kill: under machine load that can happen
    # without the mutant (audit B-3); such a mutant is reported INCONCLUSIVE and counts as missed
    failed, timed = [], []
    def walk(suite):
        for sp in suite.get('specs', []):
            for t in sp.get('tests', []):
                if t.get('status') != 'unexpected': continue
                last = (t.get('results') or [{}])[-1].get('status')
                (timed if last == 'timedOut' else failed).append(sp.get('title', '?')[:60])
        for sub in suite.get('suites', []): walk(sub)
    for su in rep.get('suites', []): walk(su)
    uf = next((l.split()[-1] for l in u.splitlines() if l.startswith('ℹ fail')), '?')
    ef = len(failed)
    caught = uf not in ('0', '?') or ef > 0
    missed += not caught
    verdict = 'CAUGHT' if caught else ('INCONCLUSIVE' if timed else 'MISSED')
    print(f"{verdict:8s} {name:28s} unit-fail={uf} e2e-fail={ef} timeouts={len(timed)} {'; '.join(failed[:3])}", flush=True)
shutil.rmtree(tmp, ignore_errors=True)
sys.exit(1 if missed else 0)
