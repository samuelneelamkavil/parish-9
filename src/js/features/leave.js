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
    if (document.getElementById('view-data') && document.getElementById('view-data').classList.contains('active') && lvSelectedChild) {
        lvLoadMasses();
    }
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

function lvSelectChild(id) {
    lvSelectedChild = lvChildren.find(c => c.id === id) || null;
    if (!lvSelectedChild)
        return;
    lvRenderChildList(document.getElementById('lvChildSearch').value || '');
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
        const allAtt = await dbGetAll('attendance');
        let changes = 0;
        lvSlots.forEach(sl => {
            const idx = allAtt.findIndex(a => a.cid === lvSelectedChild.id && a.date === sl.ds && a.mt === sl.mt && a.type === 'mass');
            if (sl.checked) {
                if (idx > -1) {
                    if (allAtt[idx].status !== 'leave') {
                        allAtt[idx].status = 'leave';
                        changes++;
                    }
                } else {
                    allAtt.push({
                        id: uuid(), cid: lvSelectedChild.id, type: 'mass', date: sl.ds, mt: sl.mt, day: sl.day, month, year, status: 'leave'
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
            await dbReplaceAll({
                attendance: allAtt
            });
            await auditLog('LEAVE_MARK', 'Leave marked for ' + lvSelectedChild.name + ' — ' + MONTHS[month - 1] + ' ' + year + ' (' + changes + ' changes)');
            toast(changes + ' leave record' + (changes !== 1 ? 's' : '') + ' saved!', 'success');
            statusEl.innerHTML = '<div class="lv-status lv-status-ok"><span>✅</span><span>' + changes + ' record' + (changes !== 1 ? 's' : '') + ' saved for ' + MONTHS[month - 1] + ' ' + year + '. Visible in the Register now.</span></div>';
            lvSetStep(4);
            // refresh slot statuses silently
            const freshAtt = await dbGetAll('attendance');
            lvSlots.forEach(sl => {
                const rec = freshAtt.find(a => a.cid === lvSelectedChild.id && a.date === sl.ds && a.mt === sl.mt && a.type === 'mass');
                sl.status = rec ? rec.status : '';
                sl.checked = sl.status === 'leave';
            });
            lvRenderSlots();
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

