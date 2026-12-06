/* ===== features/assignment.js ===== */
/**
 * Mass duty assignment — Stage 3 & Stage 6:
 *   - 3 duties per Mass (Prayer, Lekhanam, Dhoopam), coverage & experience warnings
 *   - "On leave this Sunday" list with shortage check
 *   - Same-day conflict warnings
 *   - Share weekly duty list on WhatsApp (Malayalam / English template)
 */

let assignDay = '', assignTime = '';
let assignBulkSel = new Set(), assignBulkAvail = [];

async function initAssignment() {
    const masses = await getMasses();
    let dayH = '';
    massDays(masses).forEach(d => dayH += '<button class="selector-pill ' + (d === assignDay ? 'active' : '') + '" onclick="pickAssignDay(\'' + d + '\')">' + d.substring(0, 3) + '</button>');
    document.getElementById('assignDayPills').innerHTML = dayH;
    renderAssignTimePills(masses);
    renderAssignments();
}

async function renderAssignTimePills(masses) {
    if (!masses)
        masses = await getMasses();
    const times = (assignDay && masses[assignDay]) || [];
    let h = '';
    times.forEach(t => h += '<button class="selector-pill ' + (t === assignTime ? 'active' : '') + '" onclick="pickAssignTime(\'' + t + '\')">' + t + '</button>');
    document.getElementById('assignTimePills').innerHTML = h || '<span class="text-muted text-sm">Select a day first</span>';
}

function pickAssignDay(d) {
    assignDay = d;
    assignTime = '';
    initAssignment();
}

function pickAssignTime(t) {
    assignTime = t;
    renderAssignments();
    document.querySelectorAll('#assignTimePills .selector-pill').forEach(p => p.classList.toggle('active', p.textContent === t));
}

/** Number of Masses a child serves each week: "2/wk". */
function dutyCountMap(assignments) {
    const counts = {};
    assignments.forEach(a => { counts[a.cid] = (counts[a.cid] || 0) + 1; });
    return counts;
}

function dutyChip(counts, childId) {
    return ' <span class="duty-chip" title="Masses served each week">' + (counts[childId] || 0) + '/wk</span>';
}

/** Every Mass needs at least one Experienced or Senior server. */
function hasExperiencedServer(assigned, children) {
    return assigned.some(a => { const c = children.find(x => x.id === a.cid); return c && ['experienced', 'senior'].includes(normalizeChild(c).level); });
}

/** The three duties of every Mass. Each needs ONE server, so a Mass needs at least 3 servers. */
const DUTY_NAMES = { P: 'Prayer', L: 'Lekhanam', D: 'Dhoopam' };
const SERVERS_PER_MASS = DUTIES.length;

/** Upcoming Sunday date (today if Sunday, otherwise next Sunday). */
function getUpcomingSunday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const diff = (7 - d.getDay()) % 7;
    d.setDate(d.getDate() + diff);
    return d;
}

/** Stage 6: "On leave this Sunday" card + shortage check. */
function renderSundayLeave(children, assignments, attendance) {
    const sun = getUpcomingSunday();
    const sunISO = fmtDateISO(sun);
    const leaveRecs = attendance.filter(a => a.type === 'mass' && a.date === sunISO && a.status === 'leave');
    const leaveIds = [...new Set(leaveRecs.map(a => a.cid))];

    let h = '<div class="card"><div class="flex-between mb-8"><div class="card-title" style="margin:0"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-leave"/></svg></span> On leave this Sunday (' + fmtShort(sun) + ')</div></div>';
    if (!leaveIds.length) {
        h += '<div class="text-sm text-muted">No servers on leave for Sunday ' + fmtShort(sun) + '.</div>';
    } else {
        const impactedMasses = {};
        leaveIds.forEach(cid => {
            const ch = children.find(c => c.id === cid);
            if (!ch)
                return;
            const sunMasses = assignments.filter(a => a.cid === cid && a.day === 'Sunday').map(a => a.mt);
            sunMasses.forEach(mt => { impactedMasses[mt] = (impactedMasses[mt] || 0) + 1; });
            const mtLabel = sunMasses.length ? sunMasses.join(', ') : 'No Sunday Mass assigned';
            h += '<div class="duty-leave-row"><span class="fw-700">' + esc(ch.name) + '</span><span class="text-sm text-muted">' + esc(mtLabel) + '</span></div>';
        });
        Object.keys(impactedMasses).forEach(mt => {
            const assignedCount = assignments.filter(a => a.day === 'Sunday' && a.mt === mt).length;
            const remaining = assignedCount - impactedMasses[mt];
            if (remaining < SERVERS_PER_MASS) {
                h += '<div class="warn-note">Sunday ' + esc(mt) + ': only ' + Math.max(0, remaining) + ' of ' + SERVERS_PER_MASS + ' servers available after leave.</div>';
            }
        });
    }
    h += '<button type="button" class="btn btn-primary btn-block mt-12" onclick="shareWeeklyRosterWA()">💬 Share Sunday Duty List (WhatsApp)</button>';
    return h + '</div>';
}

/** Stage 6: Conflict warnings — same-day double-bookings across all Masses. */
function renderConflicts(children, assignments) {
    const byChildDay = {};
    assignments.forEach(a => {
        const k = a.cid + '||' + a.day;
        if (!byChildDay[k])
            byChildDay[k] = [];
        if (!byChildDay[k].includes(a.mt))
            byChildDay[k].push(a.mt);
    });
    const conflicts = [];
    Object.entries(byChildDay).forEach(([k, mts]) => {
        if (mts.length < 2)
            return;
        const parts = k.split('||');
        const ch = children.find(c => c.id === parts[0]);
        if (ch)
            conflicts.push({ name: ch.name, day: parts[1], mts });
    });
    if (!conflicts.length)
        return '';
    let h = '<div class="card"><div class="card-title"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-alert"/></svg></span> Schedule Conflicts (' + conflicts.length + ')</div>';
    conflicts.forEach(c => {
        h += '<div class="duty-conflict-item"><b>' + esc(c.name) + '</b> is assigned to ' + c.mts.length + ' Masses on ' + esc(c.day) + ': ' + esc(c.mts.join(', ')) + '</div>';
    });
    return h + '</div>';
}

/** Stage 6: Share upcoming Sunday's duty list on WhatsApp using domain/messages.js template. */
async function shareWeeklyRosterWA() {
    const masses = await getMasses();
    const children = await dbGetAll('children');
    const assignments = await dbGetAll('assignments');
    const attendance = await dbGetAll('attendance');
    const sun = getUpcomingSunday();
    const sunISO = fmtDateISO(sun);
    const sunTimes = masses.Sunday || [];
    const leaveSet = new Set(attendance.filter(a => a.type === 'mass' && a.date === sunISO && a.status === 'leave').map(a => a.cid));
    const s = await messageSettings();
    const ml = s.lang === 'ml';
    const dLabels = ml ? { P: 'പ്രയർ', L: 'ലേഖനം', D: 'ധൂപം' } : { P: 'Prayer', L: 'Lekhanam', D: 'Dhoopam' };

    const lines = [];
    sunTimes.forEach(t => {
        const list = rosList(children, assignments, 'Sunday', rosNorm(t));
        const r = rosDuty(list, new Date(sun), 'Sunday');
        const assigned = assignments.filter(a => a.day === 'Sunday' && a.mt === t);
        const onLeaveNames = assigned
            .filter(a => leaveSet.has(a.cid))
            .map(a => { const c = children.find(x => x.id === a.cid); return c ? c.name : ''; })
            .filter(Boolean);

        lines.push('⛪ ' + t);
        ['P', 'L', 'D'].forEach(k => {
            const name = r[k] || (ml ? '— (ആവശ്യമുണ്ട്)' : '— (needed)');
            const isLv = r[k] && onLeaveNames.includes(r[k]);
            lines.push('  • ' + dLabels[k] + ': ' + name + (isLv ? (ml ? ' (ലീവ്)' : ' (Leave)') : ''));
        });
        if (onLeaveNames.length)
            lines.push('  ' + (ml ? 'ലീവ്: ' : 'On leave: ') + onLeaveNames.join(', '));
        lines.push('');
    });

    const listText = lines.length ? lines.join('\n').trim() : (ml ? 'കുർബാനകൾ ക്രമീകരിച്ചിട്ടില്ല.' : 'No Sunday Masses configured.');
    const text = fillTemplate(templateText('weeklyRoster', s.lang, s.edits), {
        parish: PN(),
        date: formatDate(sunISO) + ' (Sunday)',
        list: listText
    });

    openModal('Weekly Duty List (WhatsApp)',
        '<div class="text-sm text-muted mb-8">Uses your template from Gear → Messages (' + (ml ? 'മലയാളം' : 'English') + ').</div>' +
        '<div class="wa-preview">' + esc(text) + '</div>' +
        '<div class="flex gap-8 mt-12"><button type="button" class="btn btn-primary btn-block" onclick="copyText(document.querySelector(\'.wa-preview\').textContent)">📋 Copy</button><a class="btn btn-secondary btn-block" href="https://wa.me/?text=' + encodeURIComponent(text) + '" target="_blank" rel="noopener noreferrer">💬 WhatsApp</a></div>');
}

/** Coverage of every Mass inside a clean collapsible accordion (uses per-Mass custom capacities). */
async function renderCoverage(assignments) {
    const masses = await getMasses();
    const rules = normalizeAssignRules(await getSetting('assignRules', null));
    let rows = '', covered = 0, total = 0;
    massDays(masses).forEach(d => (masses[d] || []).forEach(t => {
        const cap = getMassCapacity(d, t, rules);
        const n = assignments.filter(a => a.day === d && a.mt === t).length;
        total++;
        const ok = n >= cap;
        if (ok) covered++;
        rows += '<div class="checklist-item" style="cursor:pointer" onclick="pickAssignDay(\'' + d + '\');pickAssignTime(\'' + t + '\')"><span class="checklist-name">' + d.substring(0, 3) + ' ' + esc(t) + '</span><span class="text-sm" style="font-weight:700;color:' + (ok ? 'var(--present)' : 'var(--late)') + '">' + (ok ? '✓ ' + n + '/' + cap : '⚠ ' + n + '/' + cap + ' — ' + (cap - n) + ' needed') + '</span></div>';
    }));
    if (!total)
        return '';
    const short = total - covered;
    const head = short
        ? '<div class="warn-note mb-8">' + short + ' of ' + total + ' Masses need more servers. Tap any Mass below to assign, or tap ✨ Smart Auto-Assign above.</div>'
        : '<div class="text-sm text-muted mb-8">All ' + total + ' Masses meet their required server capacity.</div>';
    return '<details class="card ev-bday-acc"><summary class="ev-bday-sum"><span style="display:flex;align-items:center;gap:8px"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"/></svg></span> Mass Coverage</span><span class="ev-bday-cnt">' + covered + '/' + total + ' ▾</span></summary><div class="mt-8">' + head + rows + '</div></details>';
}

let _pendingSmartPlan = null;
let _editRules = null;
let _editRuleChildren = [];
let _editRuleMasses = {};

function renderDynamicRulesLists() {
    if (!_editRules) return;
    /* 1. Dynamic Mass-Specific Minimum Server Rules */
    const mcBox = document.getElementById('ar_massCapList');
    if (mcBox) {
        const mKeys = Object.keys(_editRules.massCapacities || {}).sort();
        mcBox.innerHTML = mKeys.length
            ? mKeys.map(k => {
                const p = k.split('|');
                return '<div class="ar-rule-row"><span class="ar-rule-txt">' + esc((p[0] || '').slice(0, 3)) + ' ' + esc(p[1] || '') + ' · <b>Min ' + _editRules.massCapacities[k] + '</b></span><button type="button" class="ar-rule-del" aria-label="Remove" onclick="arRemoveMassCap(\'' + esc(k) + '\')">✕</button></div>';
            }).join('')
            : '<div class="ar-rule-empty">All Masses use the default minimum.</div>';
    }
    /* 2. Dynamic Class Weekly & Morning/Night Timing Rules */
    const cqBox = document.getElementById('ar_classList');
    if (cqBox) {
        const keys = Object.keys(_editRules.classQuotas).sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
        cqBox.innerHTML = keys.length
            ? keys.map(k => {
                const cr = normalizeClassRule(_editRules.classQuotas[k], _editRules.defaultQuota);
                const sub = (cr.minMorning || cr.minNight)
                    ? ' <span class="text-muted">(' + [cr.minMorning ? 'AM ≥ ' + cr.minMorning : '', cr.minNight ? 'PM ≥ ' + cr.minNight : ''].filter(Boolean).join(' · ') + ')</span>'
                    : '';
                return '<div class="ar-rule-row"><span class="ar-rule-txt"><b>Class ' + esc(k) + '</b> · Max ' + cr.max + '/wk' + sub + '</span><button type="button" class="ar-rule-del" aria-label="Remove" onclick="arRemoveClassRule(\'' + esc(k) + '\')">✕</button></div>';
            }).join('')
            : '<div class="ar-rule-empty">No custom class rules added yet.</div>';
    }
    /* 3. Dynamic Mandatory Mass Rules List */
    const mrBox = document.getElementById('ar_mandList');
    if (mrBox) {
        mrBox.innerHTML = _editRules.mandatoryRules.length
            ? _editRules.mandatoryRules.map((m, i) => {
                const ch = _editRuleChildren.find(c => c.id === m.cid);
                const cname = ch ? ch.name : '(removed child)';
                return '<div class="ar-rule-row"><span class="ar-rule-txt">' + esc(m.day.slice(0, 3)) + ' ' + esc(m.mt) + ' · <b>' + esc(cname) + '</b></span><button type="button" class="ar-rule-del" aria-label="Remove" onclick="arRemoveMandRule(' + i + ')">✕</button></div>';
            }).join('')
            : '<div class="ar-rule-empty">No mandatory server rules added yet.</div>';
    }
}

function arAddMassCap() {
    const slot = String(document.getElementById('ar_capSlot').value || '');
    const minN = parseInt(document.getElementById('ar_capMin').value, 10);
    if (!slot) { toast('Select a Mass first', 'warning'); return; }
    const p = slot.split('|');
    _editRules.massCapacities[massSlotKey(p[0], p[1])] = isFinite(minN) ? Math.max(1, Math.min(12, minN)) : 3;
    renderDynamicRulesLists();
}

function arRemoveMassCap(key) {
    delete _editRules.massCapacities[key];
    renderDynamicRulesLists();
}

function arAddClassRule() {
    const cls = String(document.getElementById('ar_newClass').value || '').trim();
    const maxW = parseInt(document.getElementById('ar_newClassMax').value, 10);
    const minAM = parseInt(document.getElementById('ar_newClassAM').value, 10);
    const minPM = parseInt(document.getElementById('ar_newClassPM').value, 10);
    if (!cls) { toast('Select a class first', 'warning'); return; }
    _editRules.classQuotas[cls] = {
        max: isFinite(maxW) ? Math.max(0, Math.min(14, maxW)) : 3,
        minMorning: isFinite(minAM) ? Math.max(0, Math.min(7, minAM)) : 0,
        minNight: isFinite(minPM) ? Math.max(0, Math.min(7, minPM)) : 0
    };
    renderDynamicRulesLists();
}

function arRemoveClassRule(cls) {
    delete _editRules.classQuotas[cls];
    renderDynamicRulesLists();
}

function arAddMandRule() {
    const slot = String(document.getElementById('ar_mandSlot').value || '');
    const cid = String(document.getElementById('ar_mandChild').value || '');
    if (!slot || !cid) { toast('Select both a Mass and a child', 'warning'); return; }
    const parts = slot.split('|');
    const day = parts[0], mt = parts[1];
    if (!_editRules.mandatoryRules.some(m => m.day === day && m.mt === mt && m.cid === cid)) {
        _editRules.mandatoryRules.push({ day, mt, cid });
    }
    renderDynamicRulesLists();
}

function arRemoveMandRule(idx) {
    _editRules.mandatoryRules.splice(idx, 1);
    renderDynamicRulesLists();
}

async function openAssignRulesModal() {
    const [rawRules, childrenRaw, masses] = await Promise.all([
        getSetting('assignRules', null), dbGetAll('children'), getMasses()
    ]);
    _editRules = normalizeAssignRules(rawRules);
    _editRuleChildren = childrenRaw.map(normalizeChild).filter(c => c.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
    _editRuleMasses = masses;

    const allClasses = [...new Set([...['5','6','7','8','9','10','11','12'], ..._editRuleChildren.map(c => String(c.class || '').trim()).filter(Boolean)])].sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
    const massOpts = [];
    massDays(masses).forEach(d => (masses[d] || []).forEach(t => massOpts.push('<option value="' + esc(d + '|' + t) + '">' + esc(d.slice(0, 3) + ' ' + t) + '</option>')));
    const childOpts = _editRuleChildren.map(c => '<option value="' + esc(c.id) + '">' + esc(c.name) + (c.class ? ' (Cl ' + esc(c.class) + ')' : '') + '</option>').join('');

    let body = '<div class="ar-card">' +
        '<div class="ar-card-hdr">Default Limits</div>' +
        '<div class="ar-grid-2">' +
          '<div class="ar-field"><label for="ar_defCap">Min Servers / Mass</label><input class="form-input" id="ar_defCap" type="number" min="1" max="12" value="' + _editRules.defaultCapacity + '"></div>' +
          '<div class="ar-field"><label for="ar_defQ">Max Masses / Week</label><input class="form-input" id="ar_defQ" type="number" min="1" max="14" value="' + _editRules.defaultQuota + '"></div>' +
        '</div></div>';

    body += '<div class="ar-card">' +
        '<div class="ar-card-hdr">Mass-Specific Minimums</div>' +
        '<div class="ar-add-row">' +
          '<select class="form-select" id="ar_capSlot" style="flex:1;min-width:0"><option value="">Select Mass…</option>' + massOpts.join('') + '</select>' +
          '<input class="form-input" id="ar_capMin" type="number" min="1" max="12" value="4" style="width:64px;text-align:center" aria-label="Min servers">' +
          '<button type="button" class="btn btn-sm btn-primary" onclick="arAddMassCap()">+ Add</button>' +
        '</div>' +
        '<div id="ar_massCapList" class="ar-list"></div></div>';

    body += '<div class="ar-card">' +
        '<div class="ar-card-hdr">Class Weekly &amp; Timing Rules</div>' +
        '<div class="ar-add-row mb-8">' +
          '<select class="form-select" id="ar_newClass" style="flex:1;min-width:0"><option value="">Select Class…</option>' + allClasses.map(c => '<option value="' + esc(c) + '">Class ' + esc(c) + '</option>').join('') + '</select>' +
          '<button type="button" class="btn btn-sm btn-primary" onclick="arAddClassRule()">+ Add</button>' +
        '</div>' +
        '<div class="ar-grid-3">' +
          '<div class="ar-field"><label for="ar_newClassMax">Max / wk</label><input class="form-input" id="ar_newClassMax" type="number" min="0" max="14" value="3"></div>' +
          '<div class="ar-field"><label for="ar_newClassAM">Min AM</label><input class="form-input" id="ar_newClassAM" type="number" min="0" max="7" value="1"></div>' +
          '<div class="ar-field"><label for="ar_newClassPM">Min PM</label><input class="form-input" id="ar_newClassPM" type="number" min="0" max="7" value="1"></div>' +
        '</div>' +
        '<div id="ar_classList" class="ar-list"></div></div>';

    body += '<div class="ar-card">' +
        '<div class="ar-card-hdr">Mandatory Servers</div>' +
        '<div class="ar-grid-2 mb-8">' +
          '<select class="form-select" id="ar_mandSlot"><option value="">Select Mass…</option>' + massOpts.join('') + '</select>' +
          '<select class="form-select" id="ar_mandChild"><option value="">Select Server…</option>' + childOpts + '</select>' +
        '</div>' +
        '<button type="button" class="btn btn-sm btn-secondary btn-block" onclick="arAddMandRule()">+ Add Mandatory Server</button>' +
        '<div id="ar_mandList" class="ar-list"></div></div>';

    body += '<div class="ar-card" style="margin-bottom:0">' +
        '<div class="ar-card-hdr">Rotation Frequency</div>' +
        '<select class="form-select" id="ar_rot">' +
          '<option value="weekly"' + (_editRules.rotationMode === 'weekly' ? ' selected' : '') + '>Weekly Rotation</option>' +
          '<option value="monthly"' + (_editRules.rotationMode === 'monthly' ? ' selected' : '') + '>Monthly Rotation</option>' +
        '</select></div>';

    openModal('Assignment Rules', body, '<button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button><button type="button" class="btn btn-primary" onclick="saveAssignRules()">Save Rules</button>');
    renderDynamicRulesLists();
}

async function saveAssignRules() {
    if (!_editRules) return;
    _editRules.defaultCapacity = Math.max(1, Math.min(12, parseInt(document.getElementById('ar_defCap').value, 10) || 3));
    _editRules.defaultQuota = Math.max(1, Math.min(14, parseInt(document.getElementById('ar_defQ').value, 10) || 3));
    _editRules.rotationMode = document.getElementById('ar_rot').value === 'monthly' ? 'monthly' : 'weekly';
    await setSetting('assignRules', _editRules);
    toast('Smart assignment rules saved', 'success');
    closeModal();
    renderAssignments();
}

async function runSmartAssign(mode) {
    const [childrenRaw, masses, existing, attendance, rawRules] = await Promise.all([
        dbGetAll('children'), getMasses(), dbGetAll('assignments'), dbGetAll('attendance'), getSetting('assignRules', null)
    ]);
    const children = childrenRaw.map(normalizeChild);
    const rules = normalizeAssignRules(rawRules);
    const plan = computeSmartAssignments({ children, masses, existing, attendance, rules, mode, fromDate: new Date() });
    _pendingSmartPlan = { mode, plan };
    const title = mode === 'rotate' ? 'Preview Duty Rotation (' + rules.rotationMode + ')' : 'Preview Smart Auto-Assign';
    const classRuleCount = Object.keys(rules.classQuotas || {}).length;
    let body = '<div class="stats-grid" style="margin-bottom:10px">' +
        '<div class="stat-card sc-blue"><div class="sv">' + plan.addedCount + '</div><div class="sl">' + (mode === 'rotate' ? 'Rotated' : 'New Slots') + '</div></div>' +
        '<div class="stat-card sc-green"><div class="sv">' + plan.seniorCovered + '/' + plan.totalSlots + '</div><div class="sl">Senior OK</div></div>' +
        '<div class="stat-card sc-purple"><div class="sv">' + plan.leaveExcluded + '</div><div class="sl">Leave Skip</div></div>' +
        '</div>';
    body += '<div class="text-sm text-muted mb-8" style="line-height:1.55">• Minimum ' + rules.defaultCapacity + '+ servers per Mass (≥1 Experienced/Senior)<br>• Mandatory server rules applied: <b>' + (plan.mandatoryApplied || 0) + '</b><br>• Custom class limits active: <b>' + classRuleCount + '</b> · Leave conflicts skipped: <b>' + plan.leaveExcluded + '</b></div>';
    if (plan.warnings.length) {
        body += '<div class="warn-note" style="max-height:110px;overflow-y:auto">' + plan.warnings.slice(0, 6).map(esc).join('<br>') + (plan.warnings.length > 6 ? '<br>+ ' + (plan.warnings.length - 6) + ' more' : '') + '</div>';
    }
    openModal(title, body, '<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="applyPendingSmartPlan()">Apply Assignments</button>');
}

async function applyPendingSmartPlan() {
    if (!_pendingSmartPlan) return;
    const { mode, plan } = _pendingSmartPlan;
    _pendingSmartPlan = null;
    await dbReplaceAll({ assignments: plan.assignments });
    await auditLog('ASSIGN', (mode === 'rotate' ? 'Rotated duties (' + plan.rotationMode + ')' : 'Smart Auto-Assign') + ' — ' + plan.addedCount + ' slots assigned');
    toast((mode === 'rotate' ? 'Duties rotated' : 'Smart Auto-Assign complete') + ' (' + plan.addedCount + ' slots)', 'success');
    closeModal();
    renderAssignments();
    lvInvalidateSlots();
}

/** Who does Prayer / Lekhanam / Dhoopam at the next Masses (same rotation as the Attendance register). */
function renderNextDuties(children, assignments) {
    const list = rosList(children, assignments, assignDay, rosNorm(assignTime));
    if (!list || !list.length)
        return '';
    const di = DAYS.indexOf(assignDay), d = new Date();
    d.setHours(0, 0, 0, 0);
    while (d.getDay() !== di)
        d.setDate(d.getDate() + 1);
    let rows = '';
    for (let i = 0; i < 4; i++, d.setDate(d.getDate() + 7)) {
        const r = rosDuty(list, new Date(d), assignDay);
        rows += '<div class="duty-row"><b>' + fmtShort(d) + '</b>' + ['P', 'L', 'D'].map(k => '<span><i>' + DUTY_NAMES[k] + '</i> ' + (r[k] ? esc(r[k]) : '<em style="color:var(--late)">— needed</em>') + '</span>').join('') + '</div>';
    }
    return '<div class="card"><div class="card-title"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-users"/></svg></span> Next Masses — duties</div>' + rows + '</div>';
}

async function renderAssignments() {
    const assignments = await dbGetAll('assignments');
    const children = await dbGetAll('children');
    const attendance = await dbGetAll('attendance');
    const sundayLeaveHTML = renderSundayLeave(children, assignments, attendance);
    const conflictsHTML = renderConflicts(children, assignments);

    if (!assignDay || !assignTime) {
        document.getElementById('assignmentContent').innerHTML = sundayLeaveHTML + conflictsHTML + await renderCoverage(assignments) + '<div class="empty-state"><div class="empty-icon">⛪</div><div>Select day and time above</div></div>';
        return;
    }
    const assigned = assignments.filter(a => a.day === assignDay && a.mt === assignTime), counts = dutyCountMap(assignments);
    let h = '<div class="card"><div class="card-title"><span class="ci"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-users"/></svg></span> Assigned Servers</div>';
    if (!assigned.length)
        h += '<div class="text-muted text-sm mb-12">No one assigned yet</div>';
    else
        assigned.forEach(a => {
            const ch = children.find(c => c.id === a.cid);
            if (!ch)
                return;
            const sameDay = assignments.filter(x => x.cid === ch.id && x.day === assignDay && x.mt !== assignTime);
            const conflictTag = sameDay.length ? ' <span class="text-sm" style="color:var(--absent);font-weight:700">⚠ ' + esc(sameDay.map(x => x.mt).join(', ')) + '</span>' : '';
            h += '<div class="checklist-item"><span class="checklist-name">' + (a.isHeadBoy ? '👑 ' : '') + esc(ch.name) + dutyChip(counts, ch.id) + conflictTag + '</span><button class="btn btn-xs ' + (a.isHeadBoy ? 'btn-primary' : 'btn-secondary') + '" onclick="toggleHB(\'' + a.id + '\')">👑</button><button class="btn btn-xs btn-danger" onclick="rmAssign(\'' + a.id + '\')">✕</button></div>';
        });
    if (assigned.length < SERVERS_PER_MASS)
        h += '<div class="warn-note">This Mass needs ' + SERVERS_PER_MASS + ' servers (Prayer, Lekhanam, Dhoopam). ' + (SERVERS_PER_MASS - assigned.length) + ' more to add.</div>';
    if (assigned.length && !hasExperiencedServer(assigned, children))
        h += '<div class="warn-note">No Experienced or Senior server is assigned to this Mass yet.</div>';
    h += '<div class="data-grid-2 mt-12">' +
        '<button type="button" class="btn btn-primary" onclick="openBulkAssign()">+ Add Servers</button>' +
        '<button type="button" class="btn btn-secondary" onclick="openSubstituteFinder()">Find Substitute</button>' +
        '</div>';
    h += '</div>';
    document.getElementById('assignmentContent').innerHTML = h + renderNextDuties(children, assignments) + sundayLeaveHTML + conflictsHTML + await renderCoverage(assignments);
}

/** Quick Substitute Finder: ranks active servers free on assignDay, not on leave, lowest weekly duty first. */
async function openSubstituteFinder() {
    if (!assignDay || !assignTime) { toast('Select a weekday and Mass time first', 'warning'); return; }
    const [childrenRaw, assignments, attendance] = await Promise.all([
        dbGetAll('children'), dbGetAll('assignments'), dbGetAll('attendance')
    ]);
    const children = childrenRaw.map(normalizeChild).filter(c => c.status === 'active');
    const counts = dutyCountMap(assignments);
    const sameDayTaken = new Set(assignments.filter(a => a.day === assignDay).map(a => a.cid));
    const nextIso = typeof nextDateISOForWeekday === 'function' ? nextDateISOForWeekday(assignDay, new Date()) : '';
    const onLeave = new Set(attendance.filter(a => a.type === 'mass' && a.status === 'leave' && a.date === nextIso).map(a => a.cid));

    const candidates = children
        .filter(c => !sameDayTaken.has(c.id) && !onLeave.has(c.id))
        .sort((a, b) => (counts[a.id] || 0) - (counts[b.id] || 0) || (['senior', 'experienced'].includes(b.level) ? 1 : 0) - (['senior', 'experienced'].includes(a.level) ? 1 : 0) || a.name.localeCompare(b.name))
        .slice(0, 8);

    let body = '<div class="text-sm text-muted mb-10">Best available substitutes for <b>' + esc(assignDay) + ' · ' + esc(assignTime) + '</b> (free all day, not on leave, lowest weekly duties):</div>';
    if (!candidates.length) {
        body += '<div class="empty-state">No unassigned servers are free on ' + esc(assignDay) + '.</div>';
    } else {
        body += candidates.map(c =>
            '<div class="ar-rule-row" style="margin-bottom:6px">' +
              '<div style="min-width:0;flex:1"><div style="font-size:13px;font-weight:700;color:var(--t1)">' + esc(c.name) + dutyChip(counts, c.id) + '</div>' +
              '<div style="font-size:11px;color:var(--t3)">' + [c.class ? 'Class ' + esc(c.class) : '', esc(c.unit || ''), esc(c.level || '')].filter(Boolean).join(' · ') + '</div></div>' +
              '<button type="button" class="btn btn-sm btn-primary" onclick="quickAssignSub(\'' + c.id + '\')">Assign</button>' +
            '</div>'
        ).join('');
    }
    openModal('Quick Substitute Finder', body, '<button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>');
}

async function quickAssignSub(cid) {
    const assignments = await dbGetAll('assignments');
    if (assignments.some(a => a.day === assignDay && a.mt === assignTime && a.cid === cid)) {
        toast('Already assigned to this Mass', 'info');
        return;
    }
    await dbPut('assignments', { id: uuid(), day: assignDay, mt: assignTime, cid: cid, isHeadBoy: false });
    await auditLog('ASSIGN', 'Assigned substitute to ' + assignDay + ' ' + assignTime);
    toast('Substitute assigned', 'success');
    closeModal();
    renderAssignments();
}

async function openBulkAssign() {
    const children = (await dbGetAll('children')).filter(c => c.status === 'active'), assignments = await dbGetAll('assignments'), counts = dutyCountMap(assignments), taken = new Set(assignments.filter(a => a.day === assignDay && a.mt === assignTime).map(a => a.cid)), avail = children.filter(c => !taken.has(c.id));
    if (!avail.length) {
        toast('All active children assigned', 'info');
        return;
    }
    assignBulkSel = new Set();
    assignBulkAvail = avail;
    let body = '<p class="text-sm text-muted mb-8">' + assignDay + ' — ' + assignTime + '</p>';
    body += '<div class="bulk-top-bar"><input class="form-input" id="bulkSearch" placeholder="🔍 Search children…" oninput="filterBulkList()" autocomplete="off" style="flex:1;border-radius:var(--r-pill)"><button type="button" class="btn btn-primary btn-sm" id="bulkTopAssignBtn" onclick="saveBulkAssign()">Assign (0)</button></div>';
    body += '<div id="bulkList">';
    avail.forEach(c => {
        const warn = assignments.filter(a => a.day === assignDay && a.cid === c.id && a.mt !== assignTime);
        body += '<div class="checklist-item bulk-row" data-name="' + c.name.toLowerCase() + '" onclick="togBulk(this,\'' + c.id + '\')"><div class="checklist-check">✓</div><span class="checklist-name">' + esc(c.name) + dutyChip(counts, c.id) + '</span>' + (warn.length ? '<span class="text-sm" style="color:var(--late)">⚠️ ' + warn.map(a => a.mt).join(', ') + '</span>' : '') + '</div>';
    });
    body += '</div>';
    openModal('Add Servers', body, '<button class="btn btn-secondary" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="bulkFootAssignBtn" onclick="saveBulkAssign()">Assign Selected</button>');
    setTimeout(function () {
        var s = document.getElementById('bulkSearch');
        if (s)
            s.focus();
    }, 200);
}

function togBulk(el, id) {
    el.classList.toggle('selected');
    if (assignBulkSel.has(id))
        assignBulkSel.delete(id);
    else
        assignBulkSel.add(id);
    const n = assignBulkSel.size;
    const topBtn = document.getElementById('bulkTopAssignBtn');
    const footBtn = document.getElementById('bulkFootAssignBtn');
    if (topBtn) topBtn.textContent = 'Assign (' + n + ')';
    if (footBtn) footBtn.textContent = n ? ('Assign Selected (' + n + ')') : 'Assign Selected';
}

function filterBulkList() {
    const q = (document.getElementById('bulkSearch').value || '').toLowerCase().trim();
    document.querySelectorAll('.bulk-row').forEach(r => r.style.display = (!q || r.dataset.name.includes(q)) ? 'flex' : 'none');
}

async function saveBulkAssign() {
    if (!assignBulkSel.size) {
        toast('Select at least one child', 'warning');
        return;
    }
    const nw = [];
    assignBulkSel.forEach(cid => nw.push({
        id: uuid(), day: assignDay, mt: assignTime, cid: cid, isHeadBoy: false
    }));
    await dbPut('assignments', nw);
    await auditLog('ASSIGN', 'Assigned ' + nw.length + ' to ' + assignDay + ' ' + assignTime);
    toast(nw.length + ' assigned', 'success');
    assignBulkSel = new Set();
    closeModal();
    renderAssignments();
    lvInvalidateSlots();
}

async function rmAssign(id) {
    await dbDelete('assignments', id);
    await auditLog('UNASSIGN', 'Removed assignment');
    toast('Removed', 'info');
    renderAssignments();
    lvInvalidateSlots();
}

async function toggleHB(id) {
    const all = await dbGetAll('assignments');
    const a = all.find(x => x.id === id);
    if (a) {
        a.isHeadBoy = !a.isHeadBoy;
        await dbPut('assignments', a);
        renderAssignments();
    }
}
