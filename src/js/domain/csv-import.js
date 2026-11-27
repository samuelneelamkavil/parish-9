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
    const text = String(raw || '').trim();
    if (!text) return { value: '' };
    const iso = normalizeDate(text);
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(iso) && !isNaN(new Date(iso + 'T00:00:00').getTime()) && new Date(iso + 'T00:00:00').toISOString().slice(0, 10) === iso;
    return valid ? { value: iso } : { error: 'Date "' + text + '" is not valid. Use DD/MM/YYYY or YYYY-MM-DD' };
}

function readPhone(raw) {
    const text = String(raw || '').trim();
    if (!text) return { value: '' };
    const digits = text.replace(/\D/g, '');
    return digits.length >= 8 && digits.length <= 15 ? { value: text } : { error: 'Phone "' + text + '" does not look right' };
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
    String(raw || '').split(/[;|\n]/).map(x => x.trim()).filter(Boolean).forEach(token => {
        const m = token.match(/^([A-Za-z]+)\.?\s+(.+)$/);
        const day = m && DAY_ALIASES[m[1].toLowerCase()] || (m && DAYS.find(d => d.toLowerCase() === m[1].toLowerCase()));
        if (!m || !day) { warnings.push('"' + token + '": day not understood (use Sun, Mon, Tue ...)'); return; }
        const wanted = normalizeMassTime(m[2]);
        const time = (masses[day] || []).find(t => t.toLowerCase() === wanted) || findMatchingMassTime(wanted, masses[day] || []);
        if (!(masses[day] || []).some(t => t.toLowerCase() === String(time).toLowerCase())) {
            warnings.push(day.substring(0, 3) + ' ' + m[2].trim() + ' is not in the Mass schedule; skipped');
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
        { key: 'dob', label: 'dob', aliases: ['dob', 'dateofbirth', 'birthdate', 'birthday'], read: readDate },
        { key: 'phone1', label: 'phone1', aliases: ['phone1', 'phone', 'mobile', 'parentphone', 'whatsapp', 'contact', 'phoneno'], required: true, read: readPhone },
        { key: 'phone2', label: 'phone2', aliases: ['phone2', 'phone2emergency', 'secondphone', 'emergencyphone', 'alternatephone'], read: readPhone },
        { key: 'class', label: 'class', aliases: ['class', 'std', 'standard', 'grade'], read: readText },
        { key: 'school', label: 'school', aliases: ['school'], read: readText },
        { key: 'unit', label: 'unit', aliases: ['unit', 'prayerunit', 'kudumbakoottayma'], read: readText },
        { key: 'fatherName', label: 'father_name', aliases: ['fathername', 'father'], read: readText },
        { key: 'motherName', label: 'mother_name', aliases: ['mothername', 'mother'], read: readText },
        { key: 'joinedUnder', label: 'joined_under', aliases: ['joinedunder', 'joinedfatherstime', 'joinedfathertime', 'joinedduring', 'joinedinthetimeof'], read: readText },
        { key: 'joinedOn', label: 'joined_on', aliases: ['joinedon', 'joineddate', 'dateofjoining'], read: readDate },
        { key: 'nearUnits', label: 'near_units', aliases: ['nearunits', 'nearunit', 'nearunit1', 'nearunit2', 'nearunit3', 'nearbyunits'], collect: true, read: readText },
        { key: 'heightCm', label: 'height_cm', aliases: ['heightcm', 'height'], read: readHeight },
        { key: 'level', label: 'level', aliases: ['level', 'experience'], read: readLevel },
        { key: 'consent', label: 'parent_consent', aliases: ['parentconsent', 'consent', 'guardianconsent'], read: readYesNo },
        { key: 'masses', label: 'masses', aliases: ['masses', 'mass', 'masstimes', 'duty', 'duties'], read: readText },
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

/* ── Planning ────────────────────────────────────────────────────────── */

/** Which column index feeds which schema field: { columns: {index: field}, unknown: [header text] }. */
function mapColumns(headerRow, schema) {
    const columns = {}, unknown = [];
    headerRow.forEach((h, index) => {
        const key = headerKey(h);
        const field = schema.fields.find(f => f.aliases.includes(key));
        if (field) columns[index] = field; else if (String(h).trim()) unknown.push(String(h).trim());
    });
    return { columns: columns, unknown: unknown };
}

function childIdentity(child) {
    return String(child.name || '').toLowerCase().replace(/\s+/g, ' ').trim() + '|' + (child.dob || '');
}

/**
 * Turn a table (first row = headers) into a plan.
 * context: { masses, children (existing), events (existing), onDuplicate: 'skip' | 'update' }
 * plan: { ok, fatal, items: [{ rowNo, action, data, existingId, slots, warnings }], errors: [{ rowNo, column, message }], unknownColumns }
 */
function planImport(schema, table, context) {
    const plan = { ok: false, fatal: '', items: [], errors: [], unknownColumns: [], rowCount: 0 };
    if (!table.length) { plan.fatal = 'The file is empty.'; return plan; }
    const mapped = mapColumns(table[0], schema);
    plan.unknownColumns = mapped.unknown;
    const present = Object.values(mapped.columns).map(f => f.key);
    const missing = schema.fields.filter(f => f.required && !present.includes(f.key)).map(f => f.label);
    if (missing.length) { plan.fatal = 'Required column' + (missing.length > 1 ? 's' : '') + ' not found: ' + missing.join(', ') + '. Download the template to see the layout.'; return plan; }

    const seen = new Set();
    const existing = schema.id === 'children'
        ? new Map(context.children.map(c => [childIdentity(c), c]))
        : new Map(context.events.map(e => [e.date + '|' + e.title.toLowerCase(), e]));

    table.slice(1).forEach((cells, i) => {
        const rowNo = i + 2;                                         /* spreadsheet row number, header = 1 */
        if (!cells.some(c => String(c).trim())) return;              /* blank line */
        plan.rowCount++;
        const data = {}, warnings = [];
        let rowFailed = false;
        Object.keys(mapped.columns).forEach(index => {
            const field = mapped.columns[index], raw = cells[index] === undefined ? '' : cells[index];
            if (field.key === 'masses') { data.massesRaw = raw; return; }
            const result = field.read(raw);
            if (result.error) { plan.errors.push({ rowNo: rowNo, column: field.label, message: result.error }); rowFailed = true; return; }
            if (result.warning) warnings.push(result.warning);
            if (field.collect) { data[field.key] = (data[field.key] || []).concat(result.value ? String(result.value).split(/[;|]/).map(x => x.trim()).filter(Boolean) : []); }
            else data[field.key] = result.value;
        });
        schema.fields.filter(f => f.required).forEach(f => {
            if (!rowFailed && (data[f.key] === undefined || data[f.key] === '')) { plan.errors.push({ rowNo: rowNo, column: f.label, message: f.label + ' is empty' }); rowFailed = true; }
        });
        if (rowFailed) return;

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
        const found = existing.get(key);
        const action = found ? (context.onDuplicate === 'update' && schema.id === 'children' ? 'update' : 'skip') : 'add';
        plan.items.push({ rowNo: rowNo, action: action, data: data, existingId: found ? found.id : null, slots: slots, warnings: warnings });
    });
    plan.ok = plan.items.length > 0 || plan.errors.length === 0;
    return plan;
}

function summarisePlan(plan) {
    const count = a => plan.items.filter(i => i.action === a).length;
    return { add: count('add'), update: count('update'), skip: count('skip'), errors: plan.errors.length, warnings: plan.items.reduce((n, i) => n + i.warnings.length, 0) };
}

/** Example file for the template download. */
function templateRows(schema) {
    if (schema.id === 'events') return [
        ['date', 'title', 'type', 'time', 'notes'],
        ['2027-01-02', 'Monthly meeting', 'meeting', '5:00 pm', ''],
        ['2027-03-19', 'Parish feast', 'feast', '', 'All servers to attend']
    ];
    return [
        schema.fields.map(f => f.label),
        ['Alan Joseph', '2013-05-14', '9876543210', '', '7', 'St. Mary\'s School', 'Unit 3', 'Joseph K', 'Mary Joseph', 'Fr. Thomas', '2022-06-05', 'Unit 4; Unit 5', '142', 'experienced', 'yes', 'Sun 07:30 am; Wed 07:00 am', 'active', ''],
        ['Binu Mathew', '15/08/2012', '9123456780', '', '8', '', 'Unit 1', '', 'Annie Mathew', '', '', '', '151', 'beginner', 'yes', 'Sun 05:30 am', 'active', '']
    ];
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

