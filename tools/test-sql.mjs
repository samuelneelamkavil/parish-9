// node tools/test-sql.mjs   -- tests db/schema.sql and the backup -> SQL migration with the real SQLite engine
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { migrateBackupToSql, to24h } from './backup-to-sql.mjs';

let pass = 0, fail = 0;
const t = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); cond ? pass++ : fail++; };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };
const fresh = () => { const db = new DatabaseSync(':memory:'); db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')); return db; };
const now = Date.now();
const ts = { created_at: now, updated_at: now };

// ---- schema rules ----
let db = fresh();
t('schema creates', db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table'").get().n >= 11);
db.exec(`INSERT INTO children (id,name,created_at,updated_at) VALUES ('c1','Alan',${now},${now})`);
t('child needs a name', throws(() => db.exec(`INSERT INTO children (id,name,created_at,updated_at) VALUES ('c2','  ',${now},${now})`)));
t('bad status refused', throws(() => db.exec(`INSERT INTO children (id,name,status,created_at,updated_at) VALUES ('c3','B','gone',${now},${now})`)));
t('bad level refused', throws(() => db.exec(`INSERT INTO children (id,name,level,created_at,updated_at) VALUES ('c3','B','king',${now},${now})`)));
t('height out of range refused', throws(() => db.exec(`INSERT INTO children (id,name,height_cm,created_at,updated_at) VALUES ('c3','B',500,${now},${now})`)));
t('bad date refused', throws(() => db.exec(`INSERT INTO children (id,name,dob,created_at,updated_at) VALUES ('c3','B','13/05/2013',${now},${now})`)));
db.exec(`INSERT INTO parish (id,name,created_at,updated_at) VALUES ('p',  'P',${now},${now});
         INSERT INTO schedules (id,parish_id,name,is_active,created_at,updated_at) VALUES ('s','p','Regular',1,${now},${now});
         INSERT INTO mass_slots (id,schedule_id,weekday,start_time,created_at,updated_at) VALUES ('m1','s',0,'07:30',${now},${now})`);
t('slot time must be HH:MM', throws(() => db.exec(`INSERT INTO mass_slots (id,schedule_id,weekday,start_time,created_at,updated_at) VALUES ('m2','s',0,'7:30 am',${now},${now})`)));
t('same slot twice refused', throws(() => db.exec(`INSERT INTO mass_slots (id,schedule_id,weekday,start_time,created_at,updated_at) VALUES ('m3','s',0,'07:30',${now},${now})`)));
t('slot weekday 0..6', throws(() => db.exec(`INSERT INTO mass_slots (id,schedule_id,weekday,start_time,created_at,updated_at) VALUES ('m4','s',9,'08:00',${now},${now})`)));
db.exec(`INSERT INTO assignments (id,child_id,slot_id,created_at,updated_at) VALUES ('a1','c1','m1',${now},${now})`);
t('same child cannot be assigned twice to a Mass', throws(() => db.exec(`INSERT INTO assignments (id,child_id,slot_id,created_at,updated_at) VALUES ('a2','c1','m1',${now},${now})`)));
t('assignment needs an existing child', throws(() => db.exec(`INSERT INTO assignments (id,child_id,slot_id,created_at,updated_at) VALUES ('a3','ghost','m1',${now},${now})`)));
const att = (id, status = 'present', date = '2026-11-01') => `INSERT INTO attendance (id,child_id,kind,slot_id,session_date,session_key,status,created_at,updated_at) VALUES ('${id}','c1','mass','m1','${date}','mass:m1:${date}','${status}',${now},${now})`;
db.exec(att('t1'));
t('one attendance row per child per session', throws(() => db.exec(att('t2', 'absent'))));
t('attendance status checked', throws(() => db.exec(att('t3', 'maybe', '2026-11-08'))));
t('mass attendance needs a slot', throws(() => db.exec(`INSERT INTO attendance (id,child_id,kind,session_date,session_key,status,created_at,updated_at) VALUES ('t4','c1','mass','2026-11-15','k','present',${now},${now})`)));
db.exec(att('t5', 'absent', '2026-11-08'));
t('view gives attendance percent', db.prepare('SELECT percent p, sessions s FROM v_mass_attendance WHERE child_id=?').get('c1').p === 50);
db.exec(`UPDATE attendance SET deleted_at=${now} WHERE id='t5'`);
t('soft-deleted rows leave the view', db.prepare('SELECT percent p FROM v_mass_attendance WHERE child_id=?').get('c1').p === 100);
db.exec("DELETE FROM children WHERE id='c1'");
t('deleting a child removes their assignments and attendance (cascade)', db.prepare('SELECT count(*) n FROM assignments').get().n === 0 && db.prepare('SELECT count(*) n FROM attendance').get().n === 0);
t('time conversion', ['07:30 am', '05:00 pm', '12:00 am', '12:30 pm', 'x'].map(to24h).join() === '07:30,17:00,00:00,12:30,');

// ---- migration of a backup file ----
const backup = {
  settings: [{ id: 'parish', value: { name: "St. Mary's", group: 'Altar Boys' } }, { id: 'palette', value: 'royal' }, { id: 'appLock', value: { hash: 'x' } }, { id: 'snapshot:before-import', value: { huge: 1 } }],
  masses: [{ id: 'default', data: { Sunday: ['05:30 am', '07:30 am'], Wednesday: ['07:00 am'] } }],
  children: [
    { id: 'c1', name: 'Alan Joseph', dob: '2013-05-14', class: '7', phone1: '9876543210', phone2: '9000000000', motherName: 'Mary', fatherName: 'Joseph', joinedFathersTime: 'Fr. John', nearUnit1: 'U4', nearUnit2: 'U5', fatherOccupation: 'Driver', status: 'active', consent: { given: true, date: '2026-06-01' }, heightCm: 142, level: 'senior' },
    { id: 'c2', name: 'Binu Mathew', dob: '13/05/2013', status: 'retired', heightCm: 999, phone1: '9111111111' },
    { id: 'c3', name: '', status: 'weird' },
  ],
  assignments: [
    { id: 'a1', day: 'Sunday', mt: '07:30 am', cid: 'c1', isHeadBoy: true },
    { id: 'a2', day: 'Sunday', mt: '07:30 am', cid: 'c1' },                       // duplicate
    { id: 'a3', day: 'Sunday', mt: '09:00 am', cid: 'c2' },                       // time not in schedule -> Legacy schedule
    { id: 'a4', day: 'Sunday', mt: '07:30 am', cid: 'ghost' },                     // child no longer exists
  ],
  attendance: [
    { id: 't1', type: 'mass', date: '2026-11-01', day: 'Sunday', mt: '07:30 am', cid: 'c1', status: 'present' },
    { id: 't2', type: 'mass', date: '2026-11-01', day: 'Sunday', mt: '07:30 am', cid: 'c1', status: 'absent' },   // same session again: newest wins
    { id: 't3', type: 'mass', date: '2026-11-08', day: 'Sunday', mt: '07:30 am', cid: 'c1', status: 'leave' },
    { id: 't4', type: 'meeting', date: '2026-11-05', cid: 'c1', status: 'late' },
    { id: 't5', type: 'mass', date: '2026-11-01', day: 'Sunday', mt: '07:30 am', cid: 'ghost', status: 'present' },
    { id: 't6', type: 'mass', date: 'bad', day: 'Sunday', mt: '07:30 am', cid: 'c2', status: 'present' },
  ],
  events: [{ id: 'e1', date: '2026-12-25', title: 'Christmas Mass', type: 'feast' }, { id: 'e2', date: '', title: 'No date' }],
};
db = fresh();
const rep = migrateBackupToSql(db, backup);
const n = (sql) => db.prepare(sql).get().n;
t('migration: 3 children kept (incl. the one with bad data)', n('SELECT count(*) n FROM children') === 3 && rep.children === 3);
t('migration: old fields renamed, nothing lost', db.prepare("SELECT joined_under j, near_units n, extra e FROM children WHERE id='c1'").get().j === 'Fr. John' && JSON.parse(db.prepare("SELECT extra e FROM children WHERE id='c1'").get().e).fatherOccupation === 'Driver');
t('migration: bad height and date dropped, row still saved', db.prepare("SELECT height_cm h, dob d FROM children WHERE id='c2'").get().h === null && db.prepare("SELECT dob d FROM children WHERE id='c2'").get().d === null);
t('migration: guardians split out with primary phone', n("SELECT count(*) n FROM guardians WHERE child_id='c1'") === 4 && n("SELECT count(*) n FROM guardians WHERE is_primary=1 AND phone='9876543210'") === 1);
t('migration: duplicate assignment collapsed, orphan skipped', n('SELECT count(*) n FROM assignments') === 2 && rep.skipped.some(s => s.startsWith('assignment a4')));
t('migration: unknown Mass time kept in a Legacy schedule', n("SELECT count(*) n FROM schedules WHERE name LIKE 'Legacy%'") === 1);
t('migration: active schedule marked', n('SELECT count(*) n FROM schedules WHERE is_active=1') === 1);
t('migration: newest attendance wins for the same session', db.prepare("SELECT status s FROM attendance WHERE session_date='2026-11-01' AND kind='mass'").get().s === 'absent');
t('migration: attendance for missing child / invalid row reported, not stored', n('SELECT count(*) n FROM attendance') === 3 && rep.skipped.length >= 4);
t('migration: events kept, invalid one reported', n('SELECT count(*) n FROM events') === 1 && rep.skipped.some(s => s.startsWith('event e2')));
t('migration: PIN hash and safety copies are NOT copied', n("SELECT count(*) n FROM settings WHERE key IN ('appLock') OR key LIKE 'snapshot:%'") === 0 && n("SELECT count(*) n FROM settings WHERE key='parish'") === 1);
t('migration is all-or-nothing', (() => { const d2 = fresh(); try { migrateBackupToSql(d2, { ...backup, children: [{ id: 'c1', name: 'A' }, { id: 'c1', name: 'Duplicate id' }] }); } catch { /* expected */ } return d2.prepare('SELECT count(*) n FROM children').get().n === 0; })());
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
