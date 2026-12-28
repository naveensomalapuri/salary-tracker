#!/usr/bin/env python3
"""Mutation check: reverts each safety guard in script.js on its own (in a temp copy)
and confirms at least one unit or desktop E2E test fails. Run from the repo root:
    python3 tests/support/mutate.py
"""
import os, shutil, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = open(os.path.join(ROOT, 'script.js'), encoding='utf-8').read()

MUTANTS = {
 'loadJsonData stale':        ("    if (isStale(seq)) return false;   // month switched while loading", "    if (false) return false;   //"),
 'after-search stale':        ("    const files = await driveList(q);\n    if (isStale(seq)) return false;\n\n    prevMonth", "    const files = await driveList(q);\n\n    prevMonth"),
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
 'backdrop -> No':            ("if(e.target===el) dismissModal(el.id);", "if(e.target===el) closeModal(el.id);"),
 'strict amount regex':       ("  if (!isMoneyText(value)) return 'Please enter a valid number';", ""),
 'exact toPaise':             ("  const frac = (m[3] || '').padEnd(3, '0');", "  return Math.round(toNum(v)*100) || 0;\n  const frac = (m[3] || '').padEnd(3, '0');"),
 'calendar date check':       ("(dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) ? dt : null", "dt"),
 'max amount':                ("  if (toPaise(value) > MAX_AMOUNT * 100)", "  if (false)"),
 'loan in paise':             ("|| toPaise(r.totalLoanAmount) > 0));", "|| toNum(r.totalLoanAmount) > 0));"),
 'null section tolerated':    ("    if (obj[k] == null) continue;", "    if (obj[k] === undefined) continue;"),
 'discard unlinks first':     ("  currentFileId = null; currentFileModified = null; currentFileRev = null;\n  resetData(); setFileStatus(false); switchTab(currentTab);\n  if (hadFile)", "  if (hadFile)"),
 'carry captured pre-upload': ("  if (carry && pendingCarrySource === carry && carry.seq === seq) {", "  if (pendingCarrySource && pendingCarrySource.seq === seq) { const carry = pendingCarrySource;"),
 'deferred carry marking':    ("  if (carry && pendingCarrySource === carry && carry.seq === seq) {", "  if (false) {"),
 'id for id-less staged rows':("      if (!src._id || !/^[\\w-]+$/.test(src._id)) src._id =", "      if (false) src._id ="),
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
}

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
    e = subprocess.run('npx playwright test --project=desktop-chromium', shell=True, cwd=tmp, capture_output=True, text=True, env=env).stdout
    if 'passed' not in e and 'failed' not in e:
        print(f'ERROR    {name}: Playwright did not run\n{e[-600:]}'); missed += 1; continue
    uf = next((l.split()[-1] for l in u.splitlines() if l.startswith('ℹ fail')), '?')
    ef = sum('✘' in l for l in e.splitlines())
    caught = uf not in ('0', '?') or ef > 0
    missed += not caught
    print(f"{'CAUGHT' if caught else 'MISSED'}   {name:28s} unit-fail={uf} e2e-fail={ef}", flush=True)
shutil.rmtree(tmp, ignore_errors=True)
sys.exit(1 if missed else 0)
