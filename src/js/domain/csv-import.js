/* ===== domain/csv-import.js ===== */
/**
 * CSV IMPORT RULES (no screen code)
 * ---------------------------------------------------------------------------
 * One engine for every import:  table of rows  ->  plan  (what will be added / updated / skipped, plus errors).
 * A schema lists the columns an import understands: names people may use (aliases), which are required,
 * and how each value is read. Nothing is written here; the feature layer commits a plan in ONE transaction.
 *
 * Errors  = the row cannot be imported (reported with row number and column).
 * Warnings = the row is imported but something was left out (for example a Mass time not in the schedule).
 */

const DAY_ALIASES = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', tues: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', fri: 'Friday', sat: 'Saturday' };

function headerKey(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/* ── Value readers: return { value } or { error } (and optionally { warning }) ── */

const readText = raw => ({ value: String(raw || '').trim() });

function readDate(raw) {
    const text = String(raw === undefined || raw === null ? '' : raw).trim();
    if (!text) return { value: '' };
    const iso = parseFlexibleDate(text);
    return iso ? { value: iso } : { error: 'Date "' + text + '" is not understood (examples: 14/05/2012, 2012-05-14, 14 May 2012)' };
}

function readPhone(raw) {
    let text = String(raw === undefined || raw === null ? '' : raw).trim();
    if (!text) return { value: '' };
    if (/^\d(\.\d+)?e\+?\d+$/i.test(text)) text = Number(text).toFixed(0);          /* Excel wrote 9.88E+09 */
    const first = text.split(/[,;\/|\n]|\s+and\s+|\s*&\s*/i).map(x => x.trim()).filter(Boolean)[0] || text;
    const digits = first.replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15) return { value: first };
    return { error: 'Phone "' + text + '" does not look right' };
}

function readLevel(raw) {
    const t = String(raw || '').trim().toLowerCase();
    if (!t) return { value: '' };
    if (['beginner', 'new', 'junior'].includes(t)) return { value: 'beginner' };
    if (['experienced', 'regular', 'middle'].includes(t)) return { value: 'experienced' };
    if (['senior', 'head'].includes(t)) return { value: 'senior' };
    return { value: '', warning: 'Level "' + raw + '" not understood (use beginner / experienced / senior); left blank' };
}

function readYesNo(raw) {
    const t = String(raw || '').trim().toLowerCase();
    if (!t) return { value: '' };
    if (['yes', 'y', 'true', '1', 'given'].includes(t)) return { value: 'yes' };
    if (['no', 'n', 'false', '0'].includes(t)) return { value: 'no' };
    return { value: '', warning: 'Consent "' + raw + '" not understood (use yes / no); left blank' };
}

function readHeight(raw) {
    const text = String(raw || '').trim();
    if (!text) return { value: '' };
    const n = parseFloat(text);
    return n >= 50 && n <= 220 ? { value: n } : { error: 'Height "' + text + '" should be in centimetres (50 to 220)' };
}

function readStatus(raw) {
    const t = String(raw || '').trim().toLowerCase();
    if (!t) return { value: '' };
    const map = { active: 'active', inactive: 'inactive', alumni: 'retired', retired: 'retired', archived: 'archived' };
    return map[t] ? { value: map[t] } : { value: '', warning: 'Status "' + raw + '" not understood; left as Active' };
}

function readEventType(raw) {
    const t = String(raw || '').trim().toLowerCase();
    if (!t) return { value: 'other' };
    return EVENT_TYPES.some(x => x[0] === t) ? { value: t } : { value: 'other', warning: 'Type "' + raw + '" not recognised; saved as Other' };
}

/**
 * "Sun 07:30 am; Wed 6 pm"  ->  { slots: [{day, time}], warnings: [...] }.
 * Times that are not in the active Mass schedule are skipped with a warning (never silently).
 */
function readMassSlots(raw, masses) {
    const slots = [], warnings = [];
    let lastDay = '';
    /* Works for "Sun 07:30 am; Wed 6 pm", for Google Form tick boxes "Sunday 7:00 AM, Monday 6:30 AM", and "Sun 7 am, 9 am" (day carried over). */
    String(raw || '').split(/[;|\n,]+/).map(x => x.trim()).filter(Boolean).forEach(token => {
        const m = token.match(/^([A-Za-z]+)\.?\s*[:\-\u2013]?\s+(.+)$/);
        const named = m && (DAY_ALIASES[m[1].toLowerCase()] || DAYS.find(d => d.toLowerCase() === m[1].toLowerCase()));
        let day, timeText;
        if (named) { day = named; timeText = m[2]; lastDay = named; }
        else if (lastDay && /\d/.test(token)) { day = lastDay; timeText = token; }
        else { warnings.push('"' + token + '": day not understood (use Sun, Mon, Tue ...)'); return; }
        const wanted = normalizeMassTime(timeText);
        const time = (masses[day] || []).find(t => t.toLowerCase() === wanted) || findMatchingMassTime(wanted, masses[day] || []);
        if (!(masses[day] || []).some(t => t.toLowerCase() === String(time).toLowerCase())) {
            warnings.push(day.substring(0, 3) + ' ' + timeText.trim() + ' is not in the Mass schedule; skipped');
            return;
        }
        if (!slots.some(s => s.day === day && s.time === time)) slots.push({ day: day, time: time });
    });
    return { slots: slots, warnings: warnings };
}

/* ── Schemas ─────────────────────────────────────────────────────────── */

const CHILDREN_IMPORT = {
    id: 'children',
    title: 'Children',
    fields: [
        { key: 'name', label: 'name', aliases: ['name', 'childname', 'fullname', 'servername'], required: true, read: readText },
        { key: 'serverId', label: 'server_id', aliases: ['serverid', 'abid', 'memberid', 'servercode', 'id'], read: raw => ({ value: String(raw || '').trim().toUpperCase() }) },
        { key: 'dob', label: 'dob', aliases: ['dob', 'dateofbirth', 'birthdate', 'birthday'], read: readDate },
        { key: 'phone1', label: 'phone1', aliases: ['phone1', 'phone', 'mobile', 'parentphone', 'whatsapp', 'contact', 'phoneno'], read: readPhone },
        { key: 'phone2', label: 'phone2', aliases: ['phone2', 'phone2emergency', 'secondphone', 'emergencyphone', 'alternatephone'], read: readPhone },
        { key: 'class', label: 'class', aliases: ['class', 'std', 'standard', 'grade'], read: readText },
        { key: 'school', label: 'school', aliases: ['school'], read: readText },
        { key: 'unit', label: 'unit', aliases: ['unit', 'prayerunit', 'kudumbakoottayma'], read: readText },
        { key: 'fatherName', label: 'father_name', aliases: ['fathername', 'father'], read: readText },
        { key: 'fatherJob', label: 'father_job', aliases: ['fatherjob', 'fathersjob', 'fatheroccupation', 'fathersoccupation', 'fatherprofession', 'fatherwork'], read: readText },
        { key: 'motherName', label: 'mother_name', aliases: ['mothername', 'mother'], read: readText },
        { key: 'motherJob', label: 'mother_job', aliases: ['motherjob', 'mothersjob', 'motheroccupation', 'mothersoccupation', 'motherprofession', 'motherwork'], read: readText },
        { key: 'joinedUnder', label: 'joined_under', aliases: ['joinedunder', 'joinedfatherstime', 'joinedfathertime', 'joinedduring', 'joinedinthetimeof'], read: readText },
        { key: 'joinedOn', label: 'joined_on', aliases: ['joinedon', 'joineddate', 'dateofjoining'], read: readDate },
        { key: 'nearUnits', label: 'near_units', aliases: ['nearunits', 'nearunit', 'nearunit1', 'nearunit2', 'nearunit3', 'nearbyunits'], collect: true, read: readText },
        { key: 'heightCm', label: 'height_cm', aliases: ['heightcm', 'height'], read: readHeight },
        { key: 'level', label: 'level', aliases: ['level', 'experience'], read: readLevel },
        { key: 'consent', label: 'parent_consent', aliases: ['parentconsent', 'consent', 'guardianconsent'], read: readYesNo },
        { key: 'masses', label: 'masses', aliases: ['masses', 'mass', 'masstimes', 'duty', 'duties', 'qurbana', 'holyqurbana'], collect: true, read: readText },
        { key: 'status', label: 'status', aliases: ['status'], read: readStatus },
        { key: 'notes', label: 'notes', aliases: ['notes', 'remarks'], read: readText }
    ]
};

const EVENTS_IMPORT = {
    id: 'events',
    title: 'Year plan',
    fields: [
        { key: 'date', label: 'date', aliases: ['date', 'eventdate', 'day'], required: true, read: raw => { const r = readDate(raw); return r.value === '' && !r.error ? { error: 'Date is empty' } : r; } },
        { key: 'title', label: 'title', aliases: ['title', 'event', 'name', 'programme', 'program'], required: true, read: readText },
        { key: 'type', label: 'type', aliases: ['type', 'category'], read: readEventType },
        { key: 'time', label: 'time', aliases: ['time', 'starttime', 'at'], read: readText },
        { key: 'notes', label: 'notes', aliases: ['notes', 'remarks', 'details'], read: readText }
    ]
};

/** Returns CHILDREN_IMPORT dynamically extended with any active admin-added custom fields. */
function getChildrenImportSchema() {
    const customList = (typeof getActiveCustomFields === 'function' && typeof getChildSchemaSync === 'function')
        ? getActiveCustomFields(getChildSchemaSync())
        : [];
    if (!customList.length) return CHILDREN_IMPORT;
    const extra = customList.map(cf => ({
        key: 'custom:' + cf.key,
        customKey: cf.key,
        custom: true,
        label: cf.label,
        aliases: [...new Set([headerKey(cf.label), headerKey(cf.key)])].filter(Boolean),
        read: cf.type === 'date' ? readDate : readText
    }));
    return { id: CHILDREN_IMPORT.id, title: CHILDREN_IMPORT.title, fields: CHILDREN_IMPORT.fields.concat(extra) };
}

/* ── Planning ────────────────────────────────────────────────────────── */

/** Detects SurveyHeart / Google Form Checkbox Grid headers like "Masses [Sunday]", "Holy Qurbana - Wed", "Sunday", or "Masses [7:30 AM]". */
function detectGridMassHeader(headerText) {
    const raw = String(headerText || '').trim();
    if (!raw) return null;
    /* Prefer bracketed/parenthesised suffix if present (e.g. "Masses [Sunday]" or "Qurbana (7:30 AM)") */
    const bracket = raw.match(/[\[\(]([^\]\)]+)[\]\)]/);
    const probe = (bracket ? bracket[1] : raw).trim();
    const dayMatch = probe.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/i);
    if (dayMatch) {
        const key = dayMatch[1].toLowerCase();
        const day = DAY_ALIASES[key] || DAYS.find(d => d.toLowerCase() === key);
        if (day) return { day: day };
    }
    const timeMatch = probe.match(/\b(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i);
    if (timeMatch) {
        return { time: normalizeMassTime(timeMatch[1]) };
    }
    return null;
}

/** Automatic guess: which column feeds which field. Returns { fieldKey: [column index, ...] }. */
function autoMapColumns(headerRow, schema) {
    const mapping = {}, used = new Set();
    const keys = headerRow.map(h => headerKey(h));
    keys.forEach((key, index) => {                                    /* 1. exact name or alias */
        if (!key) return;
        const field = schema.fields.find(f => f.aliases.includes(key));
        if (!field) return;
        if (mapping[field.key] && !field.collect) return;
        (mapping[field.key] = mapping[field.key] || []).push(index); used.add(index);
    });
    if (schema.id === 'children') {                                   /* 1b. Checkbox Grid columns (SurveyHeart / Google Forms) */
        headerRow.forEach((h, index) => {
            if (used.has(index)) return;
            if (detectGridMassHeader(h)) {
                (mapping.masses = mapping.masses || []).push(index);
                used.add(index);
            }
        });
    }
    keys.forEach((key, index) => {                                    /* 2. header that contains a known word, longest word wins */
        if (!key || used.has(index)) return;
        let best = null, bestLen = 3;
        schema.fields.forEach(f => {
            if (mapping[f.key]) return;
            f.aliases.forEach(al => { if (al.length > bestLen && key.includes(al)) { best = f; bestLen = al.length; } });
        });
        if (best) { mapping[best.key] = [index]; used.add(index); }
    });
    return mapping;
}

/** Column pairs to read: [{ index, field }], and the headers nobody uses. */
function mapColumns(headerRow, schema, mapping) {
    mapping = mapping || autoMapColumns(headerRow, schema);
    const pairs = [], usedIdx = new Set();
    schema.fields.forEach(f => (mapping[f.key] || []).forEach(index => { pairs.push({ index: index, field: f }); usedIdx.add(index); }));
    const unknown = headerRow.map((h, i) => usedIdx.has(i) ? '' : String(h).trim()).filter(Boolean);
    return { pairs: pairs, unknown: unknown };
}

function normFullName(name) {
    return String(name || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function childIdentity(child) {
    const sid = String(child.serverId || '').trim().toUpperCase();
    return sid ? ('id:' + sid) : ('name:' + normFullName(child.name));
}

/**
 * Priority 1: Match by Server ID (e.g. AB01).
 * Priority 2: Match by normalized Full Name (disambiguated by DOB if multiple share the same name).
 */
function matchExistingChild(data, byServerId, byName) {
    const sid = String(data.serverId || '').trim().toUpperCase();
    if (sid && byServerId.has(sid)) return { match: byServerId.get(sid), via: 'Server ID' };
    const nk = normFullName(data.name);
    if (!nk || !byName.has(nk)) return { match: null };
    const list = byName.get(nk);
    if (list.length === 1) return { match: list[0], via: 'Full Name' };
    if (data.dob) {
        const exact = list.find(c => c.dob === data.dob);
        if (exact) return { match: exact, via: 'Full Name + DOB' };
    }
    return { match: null, ambiguous: true };
}

/**
 * Turn a table (first row = headers) into a plan.
 * context: { masses, children (existing), events (existing), onDuplicate: 'merge' | 'update' | 'skip' }
 * plan: { ok, fatal, items: [{ rowNo, action, data, existingId, slots, warnings }], errors: [{ rowNo, column, message }], unknownColumns }
 */
function planImport(schema, table, context) {
    const plan = { ok: false, fatal: '', items: [], errors: [], unknownColumns: [], rowCount: 0 };
    if (!table.length) { plan.fatal = 'The file is empty.'; return plan; }
    const mapped = mapColumns(table[0], schema, context.mapping);
    plan.unknownColumns = mapped.unknown;
    const present = mapped.pairs.map(p => p.field.key);
    const missing = schema.fields.filter(f => f.required && !present.includes(f.key)).map(f => f.label);
    if (missing.length) { plan.fatal = 'Required column' + (missing.length > 1 ? 's' : '') + ' not found: ' + missing.join(', ') + '. Match it to a column of your file.'; return plan; }

    const seen = new Set();
    const existingByServerId = new Map();
    const existingByName = new Map();
    if (schema.id === 'children') {
        (context.children || []).forEach(c => {
            const sid = String(c.serverId || '').trim().toUpperCase();
            if (sid) existingByServerId.set(sid, c);
            const nk = normFullName(c.name);
            if (nk) {
                if (!existingByName.has(nk)) existingByName.set(nk, []);
                existingByName.get(nk).push(c);
            }
        });
    }
    const existingEvents = schema.id === 'events'
        ? new Map((context.events || []).map(e => [e.date + '|' + e.title.toLowerCase(), e]))
        : null;

    table.slice(1).forEach((cells, i) => {
        const rowNo = i + 2;                                         /* spreadsheet row number, header = 1 */
        if (!cells.some(c => String(c).trim())) return;              /* blank line */
        plan.rowCount++;
        const data = {}, warnings = [];
        let rowFailed = false;
        mapped.pairs.forEach(pair => {
            const field = pair.field, raw = cells[pair.index] === undefined ? '' : cells[pair.index];
            if (field.key === 'masses') {
                const text = String(raw || '').trim();
                if (!text) return;
                const grid = detectGridMassHeader(table[0][pair.index]);
                let chunk = text;
                if (grid && grid.day) {
                    /* Day-per-column grid (e.g. header "Masses [Sunday]", cell "7:30 AM, 10:00 AM") */
                    chunk = text.split(/[;|\n,]+/).map(t => t.trim()).filter(Boolean)
                        .map(t => /^(sun|mon|tue|wed|thu|fri|sat)/i.test(t) ? t : (grid.day + ' ' + t)).join('; ');
                } else if (grid && grid.time) {
                    /* Time-per-column grid (e.g. header "Masses [7:30 AM]", cell "Sunday, Wednesday") */
                    chunk = text.split(/[;|\n,]+/).map(d => d.trim()).filter(Boolean)
                        .map(d => /\d/.test(d) ? d : (d + ' ' + grid.time)).join('; ');
                }
                data.massesRaw = data.massesRaw ? (data.massesRaw + '; ' + chunk) : chunk;
                return;
            }
            const result = field.read(raw);
            if (result.error) {
                /* A bad optional value (for example a date of birth) never rejects the child: it is left blank and reported. */
                if (field.required) { plan.errors.push({ rowNo: rowNo, column: field.label, message: result.error }); rowFailed = true; }
                else warnings.push(result.error + ' — left blank');
                return;
            }
            if (result.warning) warnings.push(result.warning);
            if (field.collect) { data[field.key] = (data[field.key] || []).concat(result.value ? String(result.value).split(/[;|]/).map(x => x.trim()).filter(Boolean) : []); }
            else data[field.key] = result.value;
        });
        schema.fields.filter(f => f.required).forEach(f => {
            if (!rowFailed && (data[f.key] === undefined || data[f.key] === '')) { plan.errors.push({ rowNo: rowNo, column: f.label, message: f.label + ' is empty' }); rowFailed = true; }
        });
        if (rowFailed) return;
        if (schema.id === 'children' && !data.phone1) warnings.push('No phone number');

        const key = schema.id === 'children' ? childIdentity(data) : data.date + '|' + data.title.toLowerCase();
        if (seen.has(key)) { plan.errors.push({ rowNo: rowNo, column: schema.fields[0].label, message: 'Same row appears twice in this file' }); return; }
        seen.add(key);

        let slots = [];
        if (schema.id === 'children' && data.massesRaw) {
            const parsed = readMassSlots(data.massesRaw, context.masses);
            slots = parsed.slots;
            warnings.push(...parsed.warnings);
        }
        delete data.massesRaw;
        let found = null;
        if (schema.id === 'children') {
            const m = matchExistingChild(data, existingByServerId, existingByName);
            if (m.ambiguous) {
                warnings.push('Multiple existing servers share this full name — add Server ID or DOB to merge safely (skipped)');
                plan.items.push({ rowNo: rowNo, action: 'skip', data: data, existingId: null, slots: slots, warnings: warnings });
                return;
            }
            found = m.match;
        } else {
            found = existingEvents.get(key) || null;
        }
        const dupMode = context.onDuplicate || 'merge';
        const action = found
            ? (schema.id === 'children' && (dupMode === 'merge' || dupMode === 'update') ? dupMode : 'skip')
            : 'add';
        plan.items.push({ rowNo: rowNo, action: action, data: data, existingId: found ? found.id : null, slots: slots, warnings: warnings });
    });
    plan.ok = plan.items.length > 0 || plan.errors.length === 0;
    return plan;
}

function summarisePlan(plan) {
    const count = a => plan.items.filter(i => i.action === a).length;
    return { add: count('add'), update: count('update') + count('merge'), skip: count('skip'), errors: plan.errors.length, warnings: plan.items.reduce((n, i) => n + i.warnings.length, 0) };
}

/** Example file for the template download. */
function templateRows(schema) {
    if (schema.id === 'events') return [
        ['date', 'title', 'type', 'time', 'notes'],
        ['2027-01-02', 'Monthly meeting', 'meeting', '5:00 pm', ''],
        ['2027-03-19', 'Parish feast', 'feast', '', 'All servers to attend']
    ];
    const r1 = ['Alan Joseph', 'AB01', '2013-05-14', '9876543210', '', '7', 'St. Mary\'s School', 'Unit 3', 'Joseph K', 'Business', 'Mary Joseph', 'Teacher', 'Fr. Thomas', '2022-06-05', 'Unit 4; Unit 5', '142', 'experienced', 'yes', 'Sun 07:30 am; Wed 07:00 am', 'active', ''];
    const r2 = ['Binu Mathew', 'AB02', '15/08/2012', '9123456780', '', '8', '', 'Unit 1', '', '', 'Annie Mathew', 'Nurse', '', '', '', '151', 'beginner', 'yes', 'Sun 05:30 am', 'active', ''];
    while (r1.length < schema.fields.length) r1.push('');
    while (r2.length < schema.fields.length) r2.push('');
    return [schema.fields.map(f => f.label), r1, r2];
}

/* ── File reading ────────────────────────────────────────────────────── */

/**
 * CSV text -> array of rows. Handles a UTF-8 BOM, quoted fields (commas, "" escapes, line breaks inside quotes),
 * and the ';' separator that some spreadsheet programs write.
 */
function parseCsvText(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const firstLine = text.split(/\r?\n/)[0] || '';
    const delimiter = (firstLine.split(';').length > firstLine.split(',').length) ? ';' : ',';
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
            else if (ch === '"') quoted = false;
            else cell += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === delimiter) { row.push(cell); cell = ''; }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(cell); cell = '';
            if (row.some(c => c.trim() !== '')) rows.push(row);
            row = [];
        } else cell += ch;
    }
    row.push(cell);
    if (row.some(c => c.trim() !== '')) rows.push(row);
    return rows;
}

/** One CSV line with every cell quoted. */
function csvLine(cells) {
    return cells.map(c => '"' + String(c === undefined || c === null ? '' : c).replace(/"/g, '""') + '"').join(',');
}

/** Table (array of rows) -> CSV text. */
function toCsv(rows) {
    return rows.map(csvLine).join('\r\n') + '\r\n';
}

