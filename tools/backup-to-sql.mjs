/**
 * Converts an app backup file (the JSON the Backup button writes) into the SQL schema in db/schema.sql.
 * This is the migration the SQLite engine will run on the phone. It never drops information:
 *   - fields the schema has no column for are kept in children.extra (JSON);
 *   - Mass slots used by old assignments / attendance but missing from the schedule are created in a "Legacy" schedule;
 *   - rows that cannot be placed (for example attendance for a child that no longer exists) are counted in the
 *     report, not silently lost.
 */
import { randomUUID } from 'node:crypto';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "07:30 am" -> "07:30", "05:00 pm" -> "17:00", "12:00 am" -> "00:00". */
export function to24h(text) {
  const m = String(text || '').trim().toLowerCase().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/);
  if (!m) return null;
  let h = parseInt(m[1], 10) % 12;
  if (m[3] === 'pm') h += 12;
  return String(h).padStart(2, '0') + ':' + m[2];
}

export function migrateBackupToSql(db, backup, deviceId = 'migration') {
  const now = Date.now();
  const report = { children: 0, guardians: 0, slots: 0, assignments: 0, attendance: 0, events: 0, skipped: [] };
  const base = (extra = {}) => ({ created_at: now, updated_at: now, device_id: deviceId, ...extra });
  const insert = (table, row) => {
    const cols = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map(c => row[c] ?? null));
  };
  const settingsOf = key => { const r = (backup.settings || []).find(x => x.id === key); return r ? r.value : undefined; };

  db.exec('BEGIN');
  try {
    const parish = settingsOf('parish') || { name: 'Parish', group: 'Altar Boys' };
    const parishId = randomUUID();
    insert('parish', { id: parishId, name: parish.name, group_name: parish.group || 'Altar Boys', place: parish.place || '', contact: parish.contact || '', ...base() });

    // schedules and slots
    const slotId = new Map();                              // "weekday|HH:MM" -> id (active schedule first)
    const schedules = settingsOf('schedules');
    const masses = (backup.masses || []).find(m => m.id === 'default')?.data || {};
    const list = schedules?.list?.length ? schedules.list : [{ id: 'regular', name: 'Regular Schedule', days: masses }];
    const activeId = schedules?.active || list[0].id;
    for (const s of list) {
      const sid = randomUUID();
      insert('schedules', { id: sid, parish_id: parishId, name: s.name, is_active: s.id === activeId ? 1 : 0, ...base() });
      for (const [day, times] of Object.entries(s.days || {})) {
        for (const t of times) {
          const hhmm = to24h(t), wd = DAYS.indexOf(day);
          if (hhmm === null || wd < 0) { report.skipped.push(`slot ${day} ${t}`); continue; }
          const id = randomUUID();
          insert('mass_slots', { id, schedule_id: sid, weekday: wd, start_time: hhmm, ...base() });
          report.slots++;
          if (s.id === activeId) slotId.set(wd + '|' + hhmm, id);
        }
      }
    }
    let legacy = null;
    const slotFor = (day, time) => {
      const wd = DAYS.indexOf(day), hhmm = to24h(time);
      if (wd < 0 || hhmm === null) return null;
      const key = wd + '|' + hhmm;
      if (slotId.has(key)) return slotId.get(key);
      if (!legacy) { legacy = randomUUID(); insert('schedules', { id: legacy, parish_id: parishId, name: 'Legacy (times used by old records)', is_active: 0, ...base() }); }
      const id = randomUUID();
      insert('mass_slots', { id, schedule_id: legacy, weekday: wd, start_time: hhmm, ...base() });
      slotId.set(key, id); report.slots++;
      return id;
    };

    // children + guardians
    const KNOWN = new Set(['id', 'name', 'dob', 'class', 'school', 'unit', 'nearUnits', 'nearUnit1', 'nearUnit2', 'nearUnit3', 'joinedUnder', 'joinedFathersTime', 'joinedOn', 'level', 'heightCm', 'consent', 'notes', 'status', 'phone1', 'phone2', 'fatherName', 'motherName', 'createdAt']);
    const childIds = new Set();
    for (const c of backup.children || []) {
      const extra = {};
      for (const k of Object.keys(c)) if (!KNOWN.has(k)) extra[k] = c[k];
      const near = Array.isArray(c.nearUnits) ? c.nearUnits : [c.nearUnit1, c.nearUnit2, c.nearUnit3].filter(Boolean);
      const status = ['active', 'inactive', 'retired', 'archived'].includes(c.status) ? c.status : 'active';
      const level = ['beginner', 'experienced', 'senior'].includes(c.level) ? c.level : 'experienced';
      const h = parseFloat(c.heightCm);
      insert('children', {
        id: c.id, name: String(c.name || '').trim() || '(no name)', dob: /^\d{4}-\d{2}-\d{2}$/.test(c.dob || '') ? c.dob : null,
        class: c.class || '', school: c.school || '', unit: c.unit || '', near_units: JSON.stringify(near.slice(0, 3)),
        joined_under: c.joinedUnder || c.joinedFathersTime || '', joined_on: c.joinedOn || null, level,
        height_cm: h >= 50 && h <= 220 ? h : null, consent_given: c.consent?.given ? 1 : 0, consent_date: c.consent?.date || null,
        notes: c.notes || '', status, extra: JSON.stringify(extra), ...base({ created_at: c.createdAt || now }),
      });
      childIds.add(c.id); report.children++;
      const g = (relation, name, phone, primary) => { if (name || phone) { insert('guardians', { id: randomUUID(), child_id: c.id, relation, name: name || '', phone: phone || '', is_primary: primary ? 1 : 0, ...base() }); report.guardians++; } };
      g('mother', c.motherName, '', false); g('father', c.fatherName, '', false);
      if (c.phone1) { insert('guardians', { id: randomUUID(), child_id: c.id, relation: 'guardian', name: '', phone: c.phone1, is_primary: 1, ...base() }); report.guardians++; }
      if (c.phone2) { insert('guardians', { id: randomUUID(), child_id: c.id, relation: 'guardian', name: 'Emergency', phone: c.phone2, is_primary: 0, ...base() }); report.guardians++; }
    }

    // assignments
    const seenAssign = new Set();
    for (const a of backup.assignments || []) {
      const sid = slotFor(a.day, a.mt);
      if (!childIds.has(a.cid) || !sid) { report.skipped.push(`assignment ${a.id}`); continue; }
      if (seenAssign.has(a.cid + sid)) continue;
      seenAssign.add(a.cid + sid);
      insert('assignments', { id: a.id || randomUUID(), child_id: a.cid, slot_id: sid, is_head_boy: a.isHeadBoy ? 1 : 0, ...base() });
      report.assignments++;
    }

    // events
    const eventIds = new Set();
    for (const e of backup.events || []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '') || !String(e.title || '').trim()) { report.skipped.push(`event ${e.id}`); continue; }
      insert('events', { id: e.id, event_date: e.date, title: e.title, type: ['feast', 'meeting', 'training', 'retreat', 'holiday'].includes(e.type) ? e.type : 'other', time_text: e.time || '', notes: e.notes || '', ...base() });
      eventIds.add(e.id); report.events++;
    }

    // attendance (the newest row wins when the same child/session appears twice)
    const rows = [...(backup.attendance || [])];
    const bySession = new Map();
    for (const a of rows) {
      if (!childIds.has(a.cid)) { report.skipped.push(`attendance ${a.id} (child missing)`); continue; }
      let kind = a.type === 'meeting' ? 'meeting' : 'mass', sid = null, key;
      if (kind === 'mass') {
        sid = slotFor(a.day, a.mt);
        if (!sid) { report.skipped.push(`attendance ${a.id} (mass slot)`); continue; }
        key = `mass:${sid}:${a.date}`;
      } else key = `meeting:${a.date}`;
      const status = ['present', 'absent', 'leave', 'late'].includes(a.status) ? a.status : null;
      if (!status || !/^\d{4}-\d{2}-\d{2}$/.test(a.date || '')) { report.skipped.push(`attendance ${a.id} (invalid)`); continue; }
      bySession.set(a.cid + '|' + key, { id: a.id || randomUUID(), child_id: a.cid, kind, slot_id: sid, event_id: null, session_date: a.date, session_key: key, status });
    }
    for (const r of bySession.values()) { insert('attendance', { ...r, ...base() }); report.attendance++; }

    // settings kept as JSON (never the PIN hash or safety copies)
    for (const s of backup.settings || []) {
      if (s.id === 'appLock' || String(s.id).startsWith('snapshot:')) continue;
      insert('settings', { key: s.id, value: JSON.stringify(s.value), updated_at: now });
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return report;
}
