/* ===== features/leave.js ===== */
/**
 * Leave management.
 */

/* ══════════════════════════════════════════════
   LEAVE MARKER — built into main app
   Reads fresh from DB every time.
   Assignment changes automatically reflected.
   lvInvalidateSlots() called whenever assignments change.
══════════════════════════════════════════════ */
let lvChildren = [], lvSelectedChild = null, lvSlots = [];

function lvInvalidateSlots() {
    lvSlots = [];
    /* If leave view is currently active and a child is selected, auto-reload */
    if (document.getElementById('view-leave') && document.getElementById('view-leave').classList.contains('active') && lvSelectedChild) {
        lvLoadMasses();
    }
}

/**
 * Unified core Leave-marking function used by BOTH manual Leave screen (lvSaveLeave)
 * and Online Leave Requests (lrAccept). Keeps attendance, audit log, and Leave UI 100% in sync.
 */
async function lvApplyLeaveChanges(child, entries, auditText) {
    if (!child || !Array.isArray(entries) || !entries.length) return 0;
    const allAtt = await dbGetAll('attendance');
    let changes = 0;
    entries.forEach(sl => {
        const ds = sl.ds;
        const mt = sl.mt;
        if (!ds || !mt) return;
        const dObj = new Date(ds + 'T00:00:00');
        const validDate = !isNaN(dObj.getTime());
        const month = sl.month || (validDate ? dObj.getMonth() + 1 : 0);
        const year = sl.year || (validDate ? dObj.getFullYear() : 0);
        const day = sl.day || (validDate ? DAYS[dObj.getDay()] : '');
        const idx = allAtt.findIndex(a => a.cid === child.id && a.date === ds && a.mt === mt && a.type === 'mass');
        if (sl.checked) {
            if (idx > -1) {
                if (allAtt[idx].status !== 'leave') {
                    allAtt[idx].status = 'leave';
                    changes++;
                }
            } else {
                allAtt.push({
                    id: uuid(), cid: child.id, type: 'mass', date: ds, mt: mt, day: day, month: month, year: year, status: 'leave'
                });
                changes++;
            }
        } else {
            if (idx > -1 && allAtt[idx].status === 'leave') {
                allAtt[idx].status = 'absent';
                changes++;
            }
        }
    });
    if (changes) {
        await dbReplaceAll({ attendance: allAtt });
        if (auditText) await auditLog('LEAVE_MARK', auditText);
        /* Refresh currently loaded manual Leave slots if the same child is open */
        if (lvSelectedChild && lvSelectedChild.id === child.id && lvSlots.length) {
            const freshAtt = await dbGetAll('attendance');
            lvSlots.forEach(sl => {
                const rec = freshAtt.find(a => a.cid === lvSelectedChild.id && a.date === sl.ds && a.mt === sl.mt && a.type === 'mass');
                sl.status = rec ? rec.status : '';
                sl.checked = sl.status === 'leave';
            });
            lvRenderSlots();
        }
    }
    return changes;
}

/* ── Online leave requests: pulled from a Google Sheet via Apps Script (Pavaratty_LeaveRequests_AppsScript.gs) ── */

let lrItems = [], lrChecking = false;

async function lrFetchJSON(fullUrl) {
    const res = await fetch(fullUrl, { method: 'GET', redirect: 'follow' });
    const text = await res.text();
    if (/^\s*</.test(text)) {
        throw new Error('Apps Script returned a web page instead of JSON — check that "Who has access" is set to "Anyone" in Deploy.');
    }
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('Invalid response from Apps Script'); }
    if (data && data.error) {
        throw new Error(data.error === 'bad key' ? 'Secret key does not match' : data.error);
    }
    return data;
}

async function lrSaveSettings() {
    const url = document.getElementById('lrUrlInput').value.trim();
    const key = document.getElementById('lrKeyInput').value.trim();
    await setSetting('leaveApiUrl', url);
    await setSetting('leaveApiKey', key);
    const status = document.getElementById('lrSettingsStatus');
    if (!url) { status.textContent = 'Cleared — online requests are off.'; toast('Saved', 'success'); return; }
    status.textContent = 'Saved — checking the connection…';
    try {
        const data = await lrFetchJSON(url + (url.includes('?') ? '&' : '?') + 'action=pending&key=' + encodeURIComponent(key));
        const n = Array.isArray(data.items) ? data.items.length : 0;
        status.textContent = '✅ Connected — the script replied correctly (' + n + ' pending request' + (n === 1 ? '' : 's') + ').';
        toast('Connected', 'success');
    } catch (e) {
        status.textContent = '⚠ Saved, but could not connect: ' + e.message;
        toast('Saved, but could not connect', 'warning');
    }
}

async function lrFillSettingsForm() {
    const url = await getSetting('leaveApiUrl', ''), key = await getSetting('leaveApiKey', '');
    const u = document.getElementById('lrUrlInput'), k = document.getElementById('lrKeyInput');
    if (u) u.value = url;
    if (k) k.value = key;
    const el = document.getElementById('lrSettingsStatus');
    if (el) el.textContent = url ? 'Ready — open the Leave screen and tap "Check now" to fetch new requests.' : 'Not set up yet — paste the Web app URL and key from Apps Script.';
}

async function lrAssignIdsNow() {
    const n = await assignServerIds();
    toast(n ? 'Gave Server IDs to ' + n + ' children' : 'Every child already has a Server ID', 'success');
}

/** Matches a request to a child: Server ID first (exact — this is what the Form collects), name as a fallback. */
function lrMatchChild(item, children) {
    const sid = String(item.serverId || '').trim().toUpperCase();
    if (sid) { const byId = children.find(c => String(c.serverId || '').toUpperCase() === sid); if (byId) return byId; }
    const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const want = norm(item.child);
    if (!want) return null;
    return children.find(c => norm(c.name) === want) ||
        children.find(c => norm(c.name).startsWith(want) || want.startsWith(norm(c.name))) ||
        children.find(c => norm(c.name).includes(want)) || null;
}

/** Extracts all valid 10-digit mobile numbers from a string (handles +91, 0091, leading 0, .0, spaces, hyphens, and multiple numbers). */
function lrExtractPhones(raw) {
    if (raw === null || raw === undefined) return [];
    const cleaned = String(raw).trim().replace(/\.0+$/g, '');
    const parts = cleaned.split(/[\/,;\n|]+/);
    const out = new Set();
    parts.forEach(p => {
        let digits = p.replace(/\D/g, '');
        if (!digits) return;
        if (digits.length > 10 && digits.startsWith('0091')) digits = digits.slice(4);
        else if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
        else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
        if (digits.length >= 10) out.add(digits.slice(-10));
        else if (digits.length >= 7) out.add(digits);
    });
    return Array.from(out);
}

function lrPhoneMatches(child, phone) {
    if (!child) return false;
    const incoming = lrExtractPhones(phone);
    if (!incoming.length) return false;
    const saved = [].concat(lrExtractPhones(child.phone1), lrExtractPhones(child.phone2));
    if (!saved.length) return false;
    return incoming.some(n => saved.includes(n));
}

/** Resolves date, day-of-week (auto-computed from date if omitted), and matched Mass time. */
function lrResolveRequest(item, masses) {
    const ds = parseFlexibleDate(item.date) || (/^\d{4}-\d{2}-\d{2}$/.test(String(item.date || '').trim()) ? String(item.date).trim() : '');
    const dObj = ds ? new Date(ds + 'T00:00:00') : null;
    const validDate = !!(dObj && !isNaN(dObj.getTime()));
    let day = DAY_ALIASES[String(item.day || '').toLowerCase().slice(0, 4)] ||
        DAYS.find(d => d.toLowerCase() === String(item.day || '').toLowerCase()) || '';
    if (!day && validDate) day = DAYS[dObj.getDay()];
    const rawTime = normalizeMassTime(item.time || '');
    const mt = findMatchingMassTime(rawTime, masses[day] || []) || rawTime || String(item.time || '').trim();
    const knownMass = !!(day && mt && (masses[day] || []).some(t => t.toLowerCase() === String(mt).toLowerCase()));
    return { ds, dObj, validDate, day, mt, knownMass };
}

let lrLastChecked = null;

async function lrCheckNow() {
    if (lrChecking) return;
    if (!navigator.onLine) {
        toast('No internet connection', 'warning');
        return;
    }
    const url = await getSetting('leaveApiUrl', ''), key = await getSetting('leaveApiKey', '');
    const card = document.getElementById('lrCard'), listEl = document.getElementById('lrList'), btn = document.getElementById('lrCheckBtn');
    if (!card) return;
    if (!url) {
        if (listEl) listEl.innerHTML = '<div class="text-sm text-muted">Not set up. Go to Settings → Online Leave Requests.</div>';
        return;
    }
    lrChecking = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
    try {
        const data = await lrFetchJSON(url + (url.includes('?') ? '&' : '?') + 'action=pending&key=' + encodeURIComponent(key));
        lrItems = Array.isArray(data.items) ? data.items : [];
        lrLastChecked = Date.now();
        await lrRenderList();
        if (!lrItems.length) toast('No new requests', 'info');
        else toast(lrItems.length + ' pending request' + (lrItems.length === 1 ? '' : 's') + ' loaded', 'success');
    } catch (e) {
        if (listEl) {
            listEl.innerHTML = '<div class="text-sm" style="color:var(--late)">Could not check: ' + esc(e.message) + '. Make sure the phone has internet and the URL/key are correct.</div>';
        }
    }
    lrChecking = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Check now'; }
}

async function lrRenderList() {
    const listEl = document.getElementById('lrList');
    if (!listEl) return;
    const stamp = lrLastChecked
        ? '<div class="text-sm text-muted mb-8" style="font-size:11px">Last checked: ' + new Date(lrLastChecked).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '</div>'
        : '';
    if (!lrItems.length) { listEl.innerHTML = stamp + '<div class="text-sm text-muted">No pending requests. Tap "Check now" to fetch from Google Sheet.</div>'; return; }
    const children = (await dbGetAll('children')).map(normalizeChild).filter(c => c.status === 'active');
    const masses = await getMasses();
    const allAtt = await dbGetAll('attendance');
    let h = stamp, matchedCount = 0;
    const rowsHtml = lrItems.map((item, i) => {
        const child = lrMatchChild(item, children);
        const phoneOk = lrPhoneMatches(child, item.phone);
        const r = lrResolveRequest(item, masses);
        const dateNice = r.validDate ? niceDate(r.ds) : '(invalid date)';
        const alreadyLeave = !!(child && r.validDate && r.mt && allAtt.some(a => a.cid === child.id && a.date === r.ds && a.mt === r.mt && a.type === 'mass' && a.status === 'leave'));
        const canAccept = !!(child && r.validDate && r.mt);
        if (canAccept) matchedCount++;
        return '<div class="lr-item"><div class="lr-head"><span>' + esc(item.serverId || item.child || '(no ID)') + '</span>' +
            (child ? (phoneOk ? '<span class="lr-badge ok">Phone matches</span>' : '<span class="lr-badge warn">Phone does not match</span>') : '<span class="lr-badge warn">ID / name not found</span>') +
            (alreadyLeave ? ' <span class="lr-badge ok">Already on leave</span>' : '') + '</div>' +
            '<div class="lr-sub">' + (child ? 'Matched: ' + esc(child.name) + ' (' + esc(child.serverId || '—') + ') · ' : '') + esc(dateNice) + ' · ' + esc(r.day || '—') + ' ' + esc(r.mt || '(no time)') + (r.knownMass ? '' : ' ⚠ not in Mass schedule') + (item.reason ? ' · ' + esc(item.reason) : '') + '</div>' +
            '<div class="lr-actions"><button type="button" class="btn btn-secondary" onclick="lrReject(' + i + ')">Reject</button>' +
            '<button type="button" class="btn btn-primary" onclick="lrAccept(' + i + ')"' + (canAccept ? '' : ' disabled') + '>Accept</button></div></div>';
    }).join('');
    if (matchedCount >= 2) {
        h += '<button type="button" class="btn btn-primary btn-sm btn-block mb-8" onclick="lrApproveAllMatched()">Approve All Matched (' + matchedCount + ')</button>';
    }
    listEl.innerHTML = h + rowsHtml;
}

async function lrApproveAllMatched() {
    if (!lrItems.length) return;
    const children = (await dbGetAll('children')).map(normalizeChild).filter(c => c.status === 'active');
    const masses = await getMasses();
    const ready = [];
    lrItems.forEach((item, idx) => {
        const child = lrMatchChild(item, children);
        const r = lrResolveRequest(item, masses);
        if (child && r.validDate && r.mt) ready.push({ idx, item, child, r });
    });
    if (!ready.length) { toast('No matched requests to approve', 'warning'); return; }
    if (!(await askConfirm('Approve ' + ready.length + ' matched online leave request(s)?', { danger: false, okLabel: 'Approve All' })))
        return;
    const doneRows = new Set();
    for (const entry of ready) {
        const { item, child, r } = entry;
        const auditText = 'Leave accepted online for ' + child.name + ' — ' + r.day + ' ' + r.mt + ' ' + r.ds + (item.reason ? ' (' + item.reason + ')' : '');
        await lvApplyLeaveChanges(child, [{
            ds: r.ds, mt: r.mt, day: r.day, month: r.dObj.getMonth() + 1, year: r.dObj.getFullYear(), checked: true
        }], auditText);
        await lrMarkOnServer(item.row, 'accepted');
        doneRows.add(item.row);
    }
    lrItems = lrItems.filter(it => !doneRows.has(it.row));
    await lrRenderList();
    toast('Approved ' + ready.length + ' leave request(s)', 'success');
}

async function lrMarkOnServer(row, status) {
    try {
        const url = await getSetting('leaveApiUrl', ''), key = await getSetting('leaveApiKey', '');
        if (url) await lrFetchJSON(url + (url.includes('?') ? '&' : '?') + 'action=mark&row=' + row + '&status=' + status + '&key=' + encodeURIComponent(key));
    } catch (e) { /* request still clears locally even if Sheet update fails */ }
}

async function lrAccept(i) {
    const item = lrItems[i];
    if (!item) return;
    const children = (await dbGetAll('children')).map(normalizeChild).filter(c => c.status === 'active');
    const child = lrMatchChild(item, children);
    if (!child) { toast('Child not found', 'warning'); return; }
    const masses = await getMasses();
    const r = lrResolveRequest(item, masses);
    if (!r.validDate || !r.mt) { toast('Invalid date or Mass time in request', 'warning'); return; }
    if (!(await askConfirm('Mark ' + child.name + ' on leave for ' + niceDate(r.ds) + ' (' + r.day + ' ' + r.mt + ')?', { danger: false, okLabel: 'Accept' })))
        return;
    const auditText = 'Leave accepted online for ' + child.name + ' — ' + r.day + ' ' + r.mt + ' ' + r.ds + (item.reason ? ' (' + item.reason + ')' : '');
    await lvApplyLeaveChanges(child, [{
        ds: r.ds, mt: r.mt, day: r.day, month: r.dObj.getMonth() + 1, year: r.dObj.getFullYear(), checked: true
    }], auditText);
    await lrMarkOnServer(item.row, 'accepted');
    lrItems.splice(i, 1);
    await lrRenderList();
    toast('Leave saved for ' + child.name, 'success');
}

async function lrReject(i) {
    const item = lrItems[i];
    if (!item) return;
    if (!(await askConfirm('Reject this leave request (' + (item.serverId || item.child || '') + ')?')))
        return;
    await lrMarkOnServer(item.row, 'rejected');
    lrItems.splice(i, 1);
    await lrRenderList();
    toast('Request rejected', 'info');
}

async function lvInit() {
    const now = new Date();
    /* Always reload fresh children from DB — picks up any additions/removals */
    lvChildren = (await dbGetAll('children')).filter(c => c.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
    /* If previously selected child no longer active, clear selection */
    if (lvSelectedChild && !lvChildren.find(c => c.id === lvSelectedChild.id)) {
        lvSelectedChild = null;
        lvSlots = [];
        document.getElementById('lvCardSlots').style.display = 'none';
    }
    lvFilterChildren();
    lvSyncChildPickerUI();
    lrRenderList();
    /* Only pre-fill month/year on first open — preserve selection on return */
    if (!document.getElementById('lvMonth').value) {
        populateMonthSel('lvMonth', now.getMonth() + 1);
        populateYearSel('lvYear', now.getFullYear());
    } else {
        /* Re-populate but preserve current selection */
        const curM = document.getElementById('lvMonth').value;
        const curY = document.getElementById('lvYear').value;
        populateMonthSel('lvMonth', parseInt(curM));
        populateYearSel('lvYear', parseInt(curY));
    }
    if (lvSelectedChild) {
        document.getElementById('lvCardMonth').style.opacity = '1';
        document.getElementById('lvCardMonth').style.pointerEvents = 'auto';
        /* If slots were invalidated (empty) but child is selected, re-render load button prompt */
        if (!lvSlots.length) {
            document.getElementById('lvCardSlots').style.display = 'none';
        } else {
            /* Refresh slot statuses from DB — attendance may have changed */
            const allAtt = await dbGetAll('attendance');
            lvSlots.forEach(sl => {
                const rec = allAtt.find(a => a.cid === lvSelectedChild.id && a.date === sl.ds && a.mt === sl.mt && a.type === 'mass');
                sl.status = rec ? rec.status : '';
                /* Don't change checked state — preserve user's current leave selections */
            });
            lvRenderSlots();
        }
    }
    lvSetStep(lvSelectedChild ? (lvSlots.length ? 3 : 2) : 1);
}

function lvSetStep(n) {
    [1, 2, 3, 4].forEach(i => {
        const el = document.getElementById('lvStep' + i);
        if (!el)
            return;
        el.classList.remove('active', 'done');
        if (i < n)
            el.classList.add('done');
        else if (i === n)
            el.classList.add('active');
    });
}

function lvFilterChildren() {
    const q = (document.getElementById('lvChildSearch').value || '').toLowerCase();
    lvRenderChildList(q);
}

function lvRenderChildList(q) {
    const list = document.getElementById('lvChildList');
    if (!list)
        return;
    const filtered = q ? lvChildren.filter(c => c.name.toLowerCase().includes(q)) : lvChildren;
    if (!filtered.length) {
        list.innerHTML = '<div style="text-align:center;padding:16px;color:var(--t3);font-size:var(--fs-1)">No children found.</div>';
        return;
    }
    list.innerHTML = filtered.map(c => {
        const sel = lvSelectedChild && lvSelectedChild.id === c.id;
        const age = c.dob ? Math.floor((Date.now() - new Date(c.dob)) / (365.25 * 24 * 3600 * 1000)) : null;
        const init = (c.name || '?').split(' ').map(w => w[0]).join('').toUpperCase().substring(0, 2);
        return `<div class="lv-child-item${sel ? ' selected' : ''}" onclick="lvSelectChild('${c.id}')">
      <div class="lv-avatar">${esc(init)}</div>
      <div style="flex:1;min-width:0">
        <div class="lv-child-name">${esc(c.name)}</div>
        <div class="lv-child-meta">${age !== null ? age + 'y · ' : ''}${c.class ? 'Class ' + c.class + ' · ' : ''}${esc(c.unit || '')}</div>
      </div>
      ${sel ? '<div class="lv-selected-tick">Selected ✓</div>' : ''}
    </div>`;
    }).join('');
}

function lvSyncChildPickerUI() {
    const picker = document.getElementById('lvChildPickerWrap');
    const bar = document.getElementById('lvPickedBar');
    if (!picker || !bar) return;
    if (lvSelectedChild) {
        picker.style.display = 'none';
        bar.style.display = 'flex';
        bar.innerHTML = '<span>✓ ' + esc(lvSelectedChild.name) + (lvSelectedChild.serverId ? ' (' + esc(lvSelectedChild.serverId) + ')' : '') + '</span>' +
            '<button type="button" class="btn btn-ghost btn-sm" onclick="lvExpandChildPicker()" style="min-height:30px;padding:3px 10px">Change</button>';
    } else {
        picker.style.display = '';
        bar.style.display = 'none';
    }
}

function lvExpandChildPicker() {
    const picker = document.getElementById('lvChildPickerWrap');
    const bar = document.getElementById('lvPickedBar');
    if (picker) picker.style.display = '';
    if (bar) bar.style.display = 'none';
    const inp = document.getElementById('lvChildSearch');
    if (inp) inp.focus();
}

function lvSelectChild(id) {
    lvSelectedChild = lvChildren.find(c => c.id === id) || null;
    if (!lvSelectedChild)
        return;
    lvRenderChildList(document.getElementById('lvChildSearch').value || '');
    lvSyncChildPickerUI();
    // unlock month card
    const mc = document.getElementById('lvCardMonth');
    mc.style.opacity = '1';
    mc.style.pointerEvents = 'auto';
    // hide slots if switching child
    document.getElementById('lvCardSlots').style.display = 'none';
    document.getElementById('lvResult').innerHTML = '';
    lvSlots = [];
    lvSetStep(2);
    setTimeout(() => mc.scrollIntoView({
        behavior: 'smooth', block: 'start'
    }), 60);
    toast(lvSelectedChild.name + ' selected', 'success');
}

async function lvLoadMasses() {
    if (!lvSelectedChild) {
        toast('Select a child first', 'warning');
        return;
    }
    /* Always reads fresh assignments + attendance from DB — reflects any changes made in Assign screen */
    const month = parseInt(document.getElementById('lvMonth').value);
    const year = parseInt(document.getElementById('lvYear').value);
    const btn = document.getElementById('lvBtnLoad');
    btn.disabled = true;
    btn.textContent = '⏳ Loading…';
    try {
        const allAssign = await dbGetAll('assignments');
        const allAtt = await dbGetAll('attendance');
        const myAssign = allAssign.filter(a => a.cid === lvSelectedChild.id);
        const slotsCard = document.getElementById('lvCardSlots');
        slotsCard.style.display = 'block';
        const noAssign = document.getElementById('lvNoAssign');
        const summary = document.getElementById('lvSummary');
        const bulkBar = document.getElementById('lvBulkBar');
        const btnSave = document.getElementById('lvSaveBtn');
        if (!myAssign.length) {
            noAssign.style.display = 'block';
            document.getElementById('lvSlotList').innerHTML = '';
            summary.style.display = 'none';
            bulkBar.style.display = 'none';
            btnSave.style.display = 'none';
            lvSetStep(3);
            slotsCard.scrollIntoView({
                behavior: 'smooth', block: 'start'
            });
            btn.disabled = false;
            btn.textContent = '📋 Load Mass Dates';
            return;
        }
        noAssign.style.display = 'none';
        // build slots
        lvSlots = [];
        myAssign.forEach(({ day, mt }) => {
            getDatesForDay(day, month, year).forEach(d => {
                const ds = fmtDateISO(d);
                const rec = allAtt.find(a => a.cid === lvSelectedChild.id && a.date === ds && a.mt === mt && a.type === 'mass');
                lvSlots.push({
                    day, mt, date: d, ds, status: rec ? rec.status : '', checked: rec ? rec.status === 'leave' : false
                });
            });
        });
        lvSlots.sort((a, b) => a.date - b.date);
        if (!lvSlots.length) {
            document.getElementById('lvSlotList').innerHTML = '<div style="text-align:center;padding:16px;color:var(--t3);font-size:var(--fs-1)">No masses found for ' + MONTHS[month - 1] + ' ' + year + ' in this child\'s schedule.</div>';
            summary.style.display = 'none';
            bulkBar.style.display = 'none';
            btnSave.style.display = 'none';
            lvSetStep(3);
            slotsCard.scrollIntoView({
                behavior: 'smooth', block: 'start'
            });
            btn.disabled = false;
            btn.textContent = '📋 Load Mass Dates';
            return;
        }
        lvRenderSlots();
        summary.style.display = 'flex';
        bulkBar.style.display = 'flex';
        btnSave.style.display = 'block';
        lvSetStep(3);
        setTimeout(() => slotsCard.scrollIntoView({
            behavior: 'smooth', block: 'start'
        }), 80);
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
    btn.disabled = false;
    btn.textContent = '📋 Load Mass Dates';
}

function lvRenderSlots() {
    const list = document.getElementById('lvSlotList');
    if (!list)
        return;
    let html = '', lastDay = '', lv = 0, pr = 0, ab = 0;
    lvSlots.forEach((sl, i) => {
        const dow = DAYS[sl.date.getDay()];
        if (dow !== lastDay) {
            html += `<div class="lv-day-hdr">${dow}</div>`;
            lastDay = dow;
        }
        const dateStr = sl.date.getDate() + ' ' + MONTHS[sl.date.getMonth()].substring(0, 3) + ' ' + sl.date.getFullYear();
        let badgeCls = 'lv-b-none', badgeTxt = '—';
        if (sl.checked) {
            badgeCls = 'lv-b-leave';
            badgeTxt = 'Leave';
            lv++;
        } else if (sl.status === 'present') {
            badgeCls = 'lv-b-present';
            badgeTxt = 'Present';
            pr++;
        } else if (sl.status === 'absent') {
            badgeCls = 'lv-b-absent';
            badgeTxt = 'Absent';
            ab++;
        } else if (sl.status === 'late') {
            badgeCls = 'lv-b-late';
            badgeTxt = 'Late';
            pr++;
        }
        const slotCls = sl.checked ? 'lv-is-leave' : sl.status === 'present' ? 'lv-is-present' : sl.status === 'absent' ? 'lv-is-absent' : sl.status === 'late' ? 'lv-is-present' : '';
        html += `<div class="lv-slot ${slotCls}" onclick="lvToggleSlot(${i})">
      <div class="lv-check">${sl.checked ? '✓' : ''}</div>
      <div style="flex:1;min-width:0">
        <div class="lv-slot-date">${dateStr}</div>
        <div class="lv-slot-time">⛪ ${esc(sl.mt)}</div>
      </div>
      <span class="lv-slot-badge ${badgeCls}">${badgeTxt}</span>
    </div>`;
    });
    list.innerHTML = html;
    // update summary chips
    document.getElementById('lvCntLv').textContent = lv;
    document.getElementById('lvCntPr').textContent = pr;
    document.getElementById('lvCntAb').textContent = ab;
    document.getElementById('lvCntTo').textContent = lvSlots.length;
}

function lvToggleSlot(i) {
    lvSlots[i].checked = !lvSlots[i].checked;
    lvRenderSlots();
}

function lvBulkLeave(markAll) {
    lvSlots.forEach(s => s.checked = markAll);
    lvRenderSlots();
    toast(markAll ? 'All masses marked as leave' : 'All leave cleared', 'info');
}

async function lvSaveLeave() {
    if (!lvSelectedChild || !lvSlots.length)
        return;
    const month = parseInt(document.getElementById('lvMonth').value);
    const year = parseInt(document.getElementById('lvYear').value);
    const btn = document.getElementById('lvSaveBtn');
    const statusEl = document.getElementById('lvResult');
    btn.disabled = true;
    btn.textContent = '⏳ Saving…';
    try {
        const entries = lvSlots.map(sl => ({
            ds: sl.ds, mt: sl.mt, day: sl.day, month, year, checked: sl.checked
        }));
        const auditText = 'Leave marked for ' + lvSelectedChild.name + ' — ' + MONTHS[month - 1] + ' ' + year;
        const changes = await lvApplyLeaveChanges(lvSelectedChild, entries, auditText);
        if (changes) {
            toast(changes + ' leave record' + (changes !== 1 ? 's' : '') + ' saved!', 'success');
            statusEl.innerHTML = '<div class="lv-status lv-status-ok"><span>✅</span><span>' + changes + ' record' + (changes !== 1 ? 's' : '') + ' saved for ' + MONTHS[month - 1] + ' ' + year + '. Visible in the Register now.</span></div>';
            lvSetStep(4);
        } else {
            toast('No changes made', 'info');
            statusEl.innerHTML = '<div class="lv-status lv-status-info"><span>ℹ️</span><span>No changes were made.</span></div>';
        }
    } catch (e) {
        toast('Save failed: ' + e.message, 'error');
        statusEl.innerHTML = '<div class="lv-status lv-status-err"><span>❌</span><span>' + e.message + '</span></div>';
    }
    btn.disabled = false;
    btn.innerHTML = '💾 Save Leave Records';
}

