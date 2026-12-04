/* ===== features/consent.js ===== */
/**
 * Stage 8: Guardian Consent Records Report & Data Retention Policy.
 */

let consentFilter = 'all';

async function openConsentReport(filter) {
    if (filter) consentFilter = filter;
    const all = (await dbGetAll('children')).map(normalizeChild);
    const active = all.filter(c => c.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
    const signed = active.filter(c => c.consent && c.consent.given);
    const pending = active.filter(c => !c.consent || !c.consent.given);
    const pct = active.length ? Math.round((signed.length / active.length) * 100) : 0;

    const shown = consentFilter === 'signed' ? signed : consentFilter === 'pending' ? pending : active;

    let body = '<div class="plan-chips">' +
        '<div class="plan-chip"><b>' + active.length + '</b><span>Active</span></div>' +
        '<div class="plan-chip ok"><b>' + signed.length + '</b><span>Signed (' + pct + '%)</span></div>' +
        '<div class="plan-chip ' + (pending.length ? 'bad' : 'ok') + '"><b>' + pending.length + '</b><span>Pending</span></div>' +
        '</div>';

    body += '<div class="segmented mb-12" role="radiogroup" aria-label="Consent filter">' +
        [['all', 'All (' + active.length + ')'], ['pending', 'Pending (' + pending.length + ')'], ['signed', 'Signed (' + signed.length + ')']].map(f =>
            '<button type="button" class="' + (consentFilter === f[0] ? 'active' : '') + '" onclick="openConsentReport(\'' + f[0] + '\')">' + f[1] + '</button>'
        ).join('') + '</div>';

    if (!shown.length) {
        body += '<div class="text-sm text-muted" style="text-align:center;padding:16px">No servers in this list.</div>';
    } else {
        body += '<div style="max-height:320px;overflow-y:auto">';
        shown.forEach(c => {
            const ok = !!(c.consent && c.consent.given);
            const gName = guardianName(c);
            const dateStr = ok && c.consent.date ? ' · ' + formatDate(c.consent.date) : '';
            body += '<div class="snap-row">' +
                '<div><b>' + esc(c.name) + '</b><small>' + esc(gName) + (c.phone1 ? ' · ' + esc(c.phone1) : '') + ' · ' +
                (ok ? '<span style="color:var(--present);font-weight:700">✓ Signed' + dateStr + '</span>' : '<span style="color:var(--absent);font-weight:700">⚠ Pending</span>') +
                '</small></div>' +
                '<div class="flex gap-6">' +
                '<button type="button" class="btn btn-xs ' + (ok ? 'btn-secondary' : 'btn-primary') + '" onclick="toggleChildConsent(\'' + c.id + '\',' + (!ok) + ')">' + (ok ? 'Undo' : 'Mark Signed') + '</button>' +
                '</div></div>';
        });
        body += '</div>';
    }

    const footer = '<button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>' +
        '<button type="button" class="btn btn-primary" onclick="exportConsentCSV()">⬇️ Export CSV</button>';
    openModal('Guardian Consent Records', body, footer);
}

async function toggleChildConsent(childId, given) {
    const all = await dbGetAll('children');
    const rec = all.find(x => x.id === childId);
    if (!rec) return;
    const norm = normalizeChild(rec);
    norm.consent = { given: !!given, date: given ? fmtDateISO(new Date()) : '' };
    await dbPut('children', norm);
    await auditLog('CONSENT', (given ? 'Marked consent signed: ' : 'Cleared consent: ') + norm.name);
    toast(norm.name + (given ? ' — consent recorded ✓' : ' — consent cleared'), given ? 'success' : 'info');
    openConsentReport();
}

async function exportConsentCSV() {
    const all = (await dbGetAll('children')).map(normalizeChild).sort((a, b) => a.name.localeCompare(b.name));
    let csv = 'child_name,status,dob,unit,guardian_name,phone,consent_given,consent_date\n';
    all.forEach(c => {
        const given = (c.consent && c.consent.given) ? 'Yes' : 'No';
        const dt = (c.consent && c.consent.date) ? c.consent.date : '';
        const vals = [c.name, c.status, c.dob || '', c.unit || '', guardianName(c), c.phone1 || '', given, dt];
        csv += vals.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',') + '\n';
    });
    dlCSV(csv, PSLUG() + '_Consent_Records_' + fmtDateISO(new Date()) + '.csv');
}

/** Data Retention Cleanup: safely prunes old audit logs or archives old inactive records after taking a safety snapshot. */
async function runRetentionCleanup() {
    const sel = document.getElementById('retentionPolicy');
    const policy = sel ? sel.value : 'keep';
    if (policy === 'keep') {
        toast('Retention is set to "Keep all records". Choose a cleanup policy first.', 'info');
        return;
    }
    if (!(await askConfirm('Run data retention cleanup? A full safety copy will be saved first.')))
        return;

    const now = Date.now();
    const DAY_MS = 24 * 60 * 60 * 1000;
    await makeSnapshot('before-retention');

    if (policy === 'audit-180' || policy === 'audit-365') {
        const days = policy === 'audit-180' ? 180 : 365;
        const cutoff = now - days * DAY_MS;
        const logs = await dbGetAll('audit');
        const kept = logs.filter(l => (l.ts || now) >= cutoff);
        const removed = logs.length - kept.length;
        if (removed > 0)
            await dbReplaceAll({ audit: kept });
        await setSetting('retentionPolicy', policy);
        await auditLog('RETENTION', 'Pruned ' + removed + ' audit entries older than ' + days + ' days');
        toast(removed ? ('Removed ' + removed + ' old audit entries') : 'No old audit entries to remove', 'success');
    } else if (policy === 'archive-old-att') {
        const cutoffISO = fmtDateISO(new Date(now - 3 * 365 * DAY_MS));
        const att = await dbGetAll('attendance');
        const kept = att.filter(a => !a.date || a.date >= cutoffISO);
        const removed = att.length - kept.length;
        if (removed > 0)
            await dbReplaceAll({ attendance: kept });
        await setSetting('retentionPolicy', policy);
        await auditLog('RETENTION', 'Pruned ' + removed + ' attendance rows older than 3 years');
        toast(removed ? ('Removed ' + removed + ' attendance records older than 3 years') : 'No attendance records older than 3 years', 'success');
    }
    updateBackupInfo();
    if (typeof refreshSnapshotCard === 'function')
        refreshSnapshotCard();
}
