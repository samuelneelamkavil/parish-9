/* ===== features/messages.js ===== */
/**
 * MESSAGES: opens WhatsApp with a ready-to-send text, and lets the coordinator edit the wording.
 * Texts and rules live in domain/messages.js. Nothing is ever sent automatically.
 */

async function messageSettings() {
    return {
        lang: await getSetting('messageLang', 'ml'),
        edits: await getSetting('messageTemplates', {}),
        countryCode: await getSetting('countryCode', '91')
    };
}

/** Next date (YYYY-MM-DD) and time the child is on duty, from the weekly assignments. */
async function nextDutyFor(childId) {
    const mine = (await dbGetAll('assignments')).filter(a => a.cid === childId);
    const today = new Date();
    let best = null;
    mine.forEach(a => {
        const dayIndex = DAYS.indexOf(a.day);
        if (dayIndex < 0) return;
        const ahead = (dayIndex - today.getDay() + 7) % 7;
        const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead);
        if (!best || ahead < best.ahead || (ahead === best.ahead && timeToMins(a.mt) < timeToMins(best.time))) best = { ahead: ahead, date: date, time: a.mt };
    });
    return best;
}

async function absencesThisMonth(childId) {
    const now = new Date();
    return (await dbGetAll('attendance')).filter(a => a.cid === childId && a.type === 'mass' && a.status === 'absent' && a.month === now.getMonth() + 1 && a.year === now.getFullYear()).length;
}

async function messageVars(child) {
    const duty = await nextDutyFor(child.id), now = new Date();
    return {
        parent: guardianName(child), child: child.name.split(/\s+/)[0], parish: PN(),
        month: MONTHS[now.getMonth()], count: await absencesThisMonth(child.id),
        date: duty ? formatDate(fmtDateISO(duty.date)) : '', time: duty ? duty.time : ''
    };
}

/** Choose a message for one child and open WhatsApp. */
async function openMessagePicker(childId) {
    const child = normalizeChild((await dbGetAll('children')).find(c => c.id === childId));
    const s = await messageSettings(), vars = await messageVars(child);
    const keys = Object.keys(MESSAGE_TEMPLATES).filter(k => MESSAGE_TEMPLATES[k].to === 'parent');
    const rows = keys.map(k => {
        const text = fillTemplate(templateText(k, s.lang, s.edits), vars);
        return '<button class="msg-option" onclick="sendMessage(\'' + childId + '\',\'' + k + '\')"><b>' + esc(MESSAGE_TEMPLATES[k].title) + '</b><span>' + esc(text) + '</span></button>';
    }).join('');
    openModal('Message to ' + esc(child.name.split(/\s+/)[0]) + '\'s parent',
        '<div class="text-sm text-muted mb-12">Tap a message. WhatsApp opens with the text ready; you press Send.</div>' + rows);
}

async function sendMessage(childId, key) {
    const child = normalizeChild((await dbGetAll('children')).find(c => c.id === childId));
    const s = await messageSettings();
    const text = fillTemplate(templateText(key, s.lang, s.edits), await messageVars(child));
    if (!child.phone1) { toast('No phone number saved for this child', 'error'); return; }
    window.open(whatsappLink(child.phone1, text, s.countryCode), '_blank');
}

/* ── Template editor (gear menu > Messages) ───────────────────────────── */

async function openTemplateEditor() {
    const s = await messageSettings();
    const body = '<div class="segmented mb-12" role="radiogroup" aria-label="Language">' +
        [['ml', 'മലയാളം'], ['en', 'English']].map(l => '<button type="button" class="' + (s.lang === l[0] ? 'on' : '') + '" onclick="setMessageLanguage(\'' + l[0] + '\')">' + l[1] + '</button>').join('') + '</div>' +
        '<div class="text-sm text-muted mb-12">Placeholders such as {child} and {date} are filled in automatically.</div>' +
        Object.keys(MESSAGE_TEMPLATES).map(k =>
            '<div class="form-group"><label class="form-label" for="tpl_' + k + '">' + esc(MESSAGE_TEMPLATES[k].title) + '</label>' +
            '<textarea class="form-textarea" id="tpl_' + k + '" rows="4">' + esc(templateText(k, s.lang, s.edits)) + '</textarea>' +
            '<button class="wz-lnk" onclick="resetTemplate(\'' + k + '\')">Reset to default</button></div>').join('');
    openModal('Messages', body, '<button class="btn btn-secondary" onclick="closeModal()">Close</button><button class="btn btn-primary" onclick="saveTemplates()">Save</button>');
}

async function setMessageLanguage(lang) {
    await setSetting('messageLang', lang);
    openTemplateEditor();
}

async function saveTemplates() {
    const s = await messageSettings(), edits = s.edits;
    Object.keys(MESSAGE_TEMPLATES).forEach(k => {
        const value = document.getElementById('tpl_' + k).value.trim();
        const isDefault = value === MESSAGE_TEMPLATES[k][s.lang];
        edits[k] = edits[k] || {};
        if (!value || isDefault) delete edits[k][s.lang]; else edits[k][s.lang] = value;
    });
    await setSetting('messageTemplates', edits);
    toast('Messages saved', 'success');
    closeModal();
}

async function resetTemplate(key) {
    const s = await messageSettings();
    document.getElementById('tpl_' + key).value = MESSAGE_TEMPLATES[key][s.lang];
}

