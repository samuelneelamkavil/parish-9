/* ===== domain/child-schema.js ===== */
/**
 * DYNAMIC CHILD SCHEMA & TEMPLATE CUSTOMIZATION (Pure Domain Module — Zero DOM Coupling)
 * ---------------------------------------------------------------------------------------
 * - Stores admin template customization in settings under 'childSchemaConfig' (< 2 KB).
 * - 8 mandatory core fields are LOCKED (reorderable, never hideable) so Reports, Attendance,
 *   Leave, Birthdays, Academic Promotion, and Smart Auto-Assign can never break.
 * - Optional built-in fields and custom fields/sections use 'Hide' / 'Restore' — zero data loss.
 * - Custom field values live in child.custom = { [key]: value }, preserved losslessly in backups & CSV.
 */

const CORE_CHILD_SECTIONS = [
    { id: 'child', label: 'Child', builtIn: true },
    { id: 'family', label: 'Family', builtIn: true },
    { id: 'parish', label: 'Parish', builtIn: true },
    { id: 'serving', label: 'Serving', builtIn: true }
];

const BUILT_IN_CHILD_FIELDS = [
    /* Child section */
    { key: 'serverId', label: 'Server ID', section: 'child', type: 'text', locked: true },
    { key: 'name', label: 'Full Name *', section: 'child', type: 'text', locked: true },
    { key: 'dob', label: 'Date of birth', section: 'child', type: 'date', locked: true },
    { key: 'class', label: 'Class', section: 'child', type: 'number', locked: true },
    { key: 'school', label: 'School', section: 'child', type: 'text', locked: false },
    /* Family section */
    { key: 'phone1', label: 'Parent phone *', section: 'family', type: 'tel', locked: true },
    { key: 'phone2', label: 'Second phone', section: 'family', type: 'tel', locked: false },
    { key: 'fatherName', label: 'Father\'s name', section: 'family', type: 'text', locked: false },
    { key: 'fatherJob', label: 'Father\'s job', section: 'family', type: 'text', locked: false },
    { key: 'motherName', label: 'Mother\'s name', section: 'family', type: 'text', locked: false },
    { key: 'motherJob', label: 'Mother\'s job', section: 'family', type: 'text', locked: false },
    /* Parish section */
    { key: 'unit', label: 'Prayer Unit', section: 'parish', type: 'text', locked: true },
    { key: 'nearUnits', label: 'Nearby units', section: 'parish', type: 'text', locked: false },
    { key: 'joinedUnder', label: 'Joined during (priest)', section: 'parish', type: 'text', locked: false },
    { key: 'joinedOn', label: 'Joined on', section: 'parish', type: 'date', locked: false },
    /* Serving section */
    { key: 'level', label: 'Level', section: 'serving', type: 'select', locked: true },
    { key: 'heightCm', label: 'Height (cm)', section: 'serving', type: 'number', locked: false },
    { key: 'status', label: 'Status', section: 'serving', type: 'select', locked: true },
    { key: 'notes', label: 'Notes', section: 'serving', type: 'textarea', locked: false }
];

const LOCKED_CHILD_FIELD_KEYS = new Set(BUILT_IN_CHILD_FIELDS.filter(f => f.locked).map(f => f.key));

let _childSchemaCache = null;

function defaultChildSchemaConfig() {
    return {
        customSections: [],    /* [{ id: 'sec_medical', label: 'Medical' }] */
        hiddenSections: [],    /* ['sec_medical'] */
        customFields: [],      /* [{ key: 'cf_blood_group', label: 'Blood Group', section: 'child', type: 'text' }] */
        hiddenFields: [],      /* ['school', 'cf_blood_group'] */
        orderBySection: {}     /* { child: ['serverId', 'name', ...] } */
    };
}

function normalizeChildSchema(raw) {
    const def = defaultChildSchemaConfig();
    if (!raw || typeof raw !== 'object') return def;
    const out = {
        customSections: Array.isArray(raw.customSections)
            ? raw.customSections.filter(s => s && s.id && s.label).map(s => ({ id: String(s.id), label: String(s.label).trim().slice(0, 28), builtIn: false }))
            : [],
        hiddenSections: Array.isArray(raw.hiddenSections)
            ? [...new Set(raw.hiddenSections.map(String).filter(id => !CORE_CHILD_SECTIONS.some(c => c.id === id)))]
            : [],
        customFields: Array.isArray(raw.customFields)
            ? raw.customFields.filter(f => f && f.key && f.label).map(f => ({
                key: String(f.key),
                label: String(f.label).trim().slice(0, 40),
                section: String(f.section || 'child'),
                type: ['text', 'number', 'date', 'tel'].includes(f.type) ? f.type : 'text',
                custom: true,
                locked: false
            }))
            : [],
        hiddenFields: Array.isArray(raw.hiddenFields)
            ? [...new Set(raw.hiddenFields.map(String).filter(k => !LOCKED_CHILD_FIELD_KEYS.has(k)))]
            : [],
        orderBySection: (raw.orderBySection && typeof raw.orderBySection === 'object') ? Object.assign({}, raw.orderBySection) : {}
    };
    return out;
}

function getChildSchemaSync() {
    if (!_childSchemaCache) _childSchemaCache = defaultChildSchemaConfig();
    return _childSchemaCache;
}

async function loadChildSchemaConfig() {
    const raw = typeof getSetting === 'function' ? await getSetting('childSchemaConfig', null) : null;
    _childSchemaCache = normalizeChildSchema(raw);
    return _childSchemaCache;
}

async function saveChildSchemaConfig(cfg) {
    _childSchemaCache = normalizeChildSchema(cfg);
    if (typeof setSetting === 'function') await setSetting('childSchemaConfig', _childSchemaCache);
    return _childSchemaCache;
}

function getVisibleSections(cfg) {
    const c = normalizeChildSchema(cfg || getChildSchemaSync());
    const hid = new Set(c.hiddenSections);
    return CORE_CHILD_SECTIONS.concat(c.customSections.filter(s => !hid.has(s.id)));
}

function getHiddenSections(cfg) {
    const c = normalizeChildSchema(cfg || getChildSchemaSync());
    const hid = new Set(c.hiddenSections);
    return c.customSections.filter(s => hid.has(s.id));
}

function getAllChildFields(cfg) {
    const c = normalizeChildSchema(cfg || getChildSchemaSync());
    return BUILT_IN_CHILD_FIELDS.concat(c.customFields);
}

function getFieldsForSection(sectionId, cfg, includeHidden) {
    const c = normalizeChildSchema(cfg || getChildSchemaSync());
    const hid = new Set(c.hiddenFields);
    const pool = getAllChildFields(c).filter(f => f.section === sectionId && (includeHidden || !hid.has(f.key)));
    const ord = Array.isArray(c.orderBySection[sectionId]) ? c.orderBySection[sectionId] : [];
    const rank = k => {
        const i = ord.indexOf(k);
        return i >= 0 ? i : 9999;
    };
    return pool.slice().sort((a, b) => rank(a.key) - rank(b.key));
}

function getHiddenFields(cfg) {
    const c = normalizeChildSchema(cfg || getChildSchemaSync());
    const hid = new Set(c.hiddenFields);
    return getAllChildFields(c).filter(f => hid.has(f.key));
}

function getActiveCustomFields(cfg) {
    const c = normalizeChildSchema(cfg || getChildSchemaSync());
    const hidF = new Set(c.hiddenFields), hidS = new Set(c.hiddenSections);
    return c.customFields.filter(f => !hidF.has(f.key) && !hidS.has(f.section));
}

function isFieldHidden(key, cfg) {
    if (LOCKED_CHILD_FIELD_KEYS.has(key)) return false;
    const c = normalizeChildSchema(cfg || getChildSchemaSync());
    return c.hiddenFields.includes(key);
}

function schemaSlug(prefix, label, existingKeys) {
    const base = prefix + String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24);
    let key = base || (prefix + Date.now());
    let n = 2;
    while (existingKeys.has(key)) { key = base + '_' + (n++); }
    return key;
}

function addCustomSectionToCfg(cfg, label) {
    const c = normalizeChildSchema(cfg);
    const clean = String(label || '').trim().slice(0, 28);
    if (!clean) return { error: 'Enter a section name', cfg: c };
    const existingIds = new Set(CORE_CHILD_SECTIONS.map(s => s.id).concat(c.customSections.map(s => s.id)));
    const id = schemaSlug('sec_', clean, existingIds);
    c.customSections.push({ id, label: clean, builtIn: false });
    return { id, cfg: c };
}

function addCustomFieldToCfg(cfg, sectionId, label, type) {
    const c = normalizeChildSchema(cfg);
    const clean = String(label || '').trim().slice(0, 40);
    if (!clean) return { error: 'Enter a field name', cfg: c };
    const existingKeys = new Set(getAllChildFields(c).map(f => f.key));
    const key = schemaSlug('cf_', clean, existingKeys);
    const safeType = ['text', 'number', 'date', 'tel'].includes(type) ? type : 'text';
    c.customFields.push({ key, label: clean, section: sectionId || 'child', type: safeType, custom: true, locked: false });
    const ord = getFieldsForSection(sectionId || 'child', c, true).map(f => f.key);
    c.orderBySection[sectionId || 'child'] = ord;
    return { key, cfg: c };
}

function hideFieldInCfg(cfg, key) {
    const c = normalizeChildSchema(cfg);
    if (LOCKED_CHILD_FIELD_KEYS.has(key)) return { error: 'Core field is locked and cannot be hidden', cfg: c };
    if (!c.hiddenFields.includes(key)) c.hiddenFields.push(key);
    return { cfg: c };
}

function restoreFieldInCfg(cfg, key) {
    const c = normalizeChildSchema(cfg);
    c.hiddenFields = c.hiddenFields.filter(k => k !== key);
    return { cfg: c };
}

function hideSectionInCfg(cfg, secId) {
    const c = normalizeChildSchema(cfg);
    if (CORE_CHILD_SECTIONS.some(s => s.id === secId)) return { error: 'Core section cannot be hidden', cfg: c };
    if (!c.hiddenSections.includes(secId)) c.hiddenSections.push(secId);
    return { cfg: c };
}

function restoreSectionInCfg(cfg, secId) {
    const c = normalizeChildSchema(cfg);
    c.hiddenSections = c.hiddenSections.filter(id => id !== secId);
    return { cfg: c };
}

function moveFieldInSection(cfg, sectionId, key, dir) {
    const c = normalizeChildSchema(cfg);
    const list = getFieldsForSection(sectionId, c, false).map(f => f.key);
    const idx = list.indexOf(key);
    const target = idx + (dir < 0 ? -1 : 1);
    if (idx < 0 || target < 0 || target >= list.length) return { cfg: c };
    const tmp = list[idx];
    list[idx] = list[target];
    list[target] = tmp;
    return reorderFieldInSection(c, sectionId, list);
}

function reorderFieldInSection(cfg, sectionId, orderedVisibleKeys) {
    const c = normalizeChildSchema(cfg);
    const allInSec = getFieldsForSection(sectionId, c, true).map(f => f.key);
    const clean = (orderedVisibleKeys || []).filter(k => allInSec.includes(k));
    const tail = allInSec.filter(k => !clean.includes(k));
    c.orderBySection[sectionId] = clean.concat(tail);
    return { cfg: c };
}
