/* ===== domain/messages.js ===== */
/**
 * WHATSAPP MESSAGES (no screen code)
 * Templates are plain text with {placeholders}. Malayalam is the default; English is kept as an alternative.
 * The app never sends anything itself: it opens WhatsApp with the text ready and the person presses Send.
 * Rules we follow: one purpose per message, private matters go to the parent privately (never a group list of
 * absent children), short, always date + time + place when asking someone to come.
 */

const MESSAGE_TEMPLATES = {
    birthday: {
        title: 'Birthday wish',
        to: 'parent',
        ml: 'പ്രിയ {parent}, {child}-ന്റെ ജന്മദിനത്തിൽ {parish} അൾത്താര ശുശ്രൂഷകരുടെ പേരിൽ ഹൃദയം നിറഞ്ഞ ആശംസകൾ. ദൈവം അനുഗ്രഹിക്കട്ടെ. 🎂',
        en: 'Dear {parent}, warm birthday wishes to {child} from all the altar servers of {parish}. God bless. 🎂'
    },
    dutyReminder: {
        title: 'Duty reminder (day before)',
        to: 'parent',
        ml: 'നമസ്കാരം {parent}, {child} നാളെ ({date}) {time}-ന് കുർബാനയിൽ ശുശ്രൂഷിക്കേണ്ടതാണ്. കൃത്യസമയത്ത് എത്തിക്കണമെന്ന് അഭ്യർത്ഥിക്കുന്നു. ദൈവം അനുഗ്രഹിക്കട്ടെ.',
        en: 'Hello {parent}, {child} is serving at Mass tomorrow ({date}) at {time}. Kindly make sure he arrives on time. God bless.'
    },
    absenceFollowUp: {
        title: 'Absence follow-up (private)',
        to: 'parent',
        ml: 'നമസ്കാരം {parent}, {child} {month} മാസത്തിൽ {count} കുർബാനയ്ക്ക് ശുശ്രൂഷയ്ക്ക് എത്തിയില്ല. എന്തെങ്കിലും ബുദ്ധിമുട്ടുണ്ടെങ്കിൽ അറിയിക്കുമല്ലോ. വരാൻ കഴിയാത്ത ദിവസങ്ങൾ മുൻകൂട്ടി അറിയിച്ചാൽ ലീവ് രേഖപ്പെടുത്താം. നന്ദി.',
        en: 'Hello {parent}, {child} missed {count} Mass duties in {month}. If there is any difficulty please let us know. Leave can be recorded if told in advance. Thank you.'
    },
    leaveNoted: {
        title: 'Leave noted',
        to: 'parent',
        ml: 'നമസ്കാരം {parent}, {child}-ന്റെ ലീവ് ({dates}) രേഖപ്പെടുത്തിയിട്ടുണ്ട്. നന്ദി.',
        en: 'Hello {parent}, {child}\'s leave ({dates}) has been recorded. Thank you.'
    },
    weeklyRoster: {
        title: 'Weekly duty list (group)',
        to: 'group',
        ml: '{parish} അൾത്താര ശുശ്രൂഷകർ: {date}\n\n{list}\n\nദൈവം അനുഗ്രഹിക്കട്ടെ.',
        en: '{parish} altar servers: {date}\n\n{list}\n\nGod bless.'
    },
    monthlySummary: {
        title: 'Monthly summary (priest)',
        to: 'priest',
        ml: '{parish} അൾത്താര ശുശ്രൂഷ: {month} സംഗ്രഹം\nശുശ്രൂഷകർ: {active}\nശരാശരി ഹാജർ: {average}%\n100% ഹാജർ: {perfect}',
        en: '{parish} altar servers: {month} summary\nServers: {active}\nAverage attendance: {average}%\nFull attendance: {perfect}'
    }
};

/** Replace {placeholders}; unknown ones are left visible so a missing value is noticed, never silently dropped. */
function fillTemplate(text, vars) {
    return String(text).replace(/\{(\w+)\}/g, (m, key) => (vars && vars[key] !== undefined && vars[key] !== '') ? String(vars[key]) : m);
}

/** WhatsApp link for a phone number. 10-digit numbers get the default country code (India, 91). */
function whatsappLink(phone, text, countryCode) {
    let digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 10) digits = (countryCode || '91') + digits;
    return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(text);
}

/** The text of one template in the chosen language, honouring the person's own edits (settings "messageTemplates"). */
function templateText(key, lang, edits) {
    const custom = edits && edits[key] && edits[key][lang];
    return custom || MESSAGE_TEMPLATES[key][lang];
}

/** Guardian name to greet: the mother's or father's first name when known, otherwise "Parent". */
function guardianName(child) {
    const name = child.motherName || child.fatherName || '';
    return name ? name.trim().split(/\s+/)[0] : 'Parent';
}

