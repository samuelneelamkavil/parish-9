/* ===== core/constants.js ===== */
/**
 * Application-wide constants (calendar, duty roles, statuses, database layout, default Mass times).
 */

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const DUTIES = ['P', 'L', 'D'];

const STATUS_LIST = ['active', 'inactive', 'retired', 'archived'];

const DB_NAME = 'PavarattyParishDB', DB_VER = 3;

/* Object stores (tables). 'events' = year plan, 'imports' = history used by "Undo import" (device-local, never backed up). */
const STORES = ['children', 'masses', 'assignments', 'attendance', 'audit', 'settings', 'events', 'imports'];

/* Stores written to / restored from a backup file. */
const BACKUP_STORES = ['children', 'assignments', 'attendance', 'events', 'audit', 'masses', 'settings'];

const DEFAULT_MASSES = {
    Sunday: ['05:30 am', '07:30 am', '10:00 am', '05:00 pm', '07:00 pm'],
    Monday: ['05:30 am', '07:30 am', '07:00 pm'], Tuesday: ['05:30 am', '07:30 am', '07:00 pm'],
    Wednesday: ['05:00 am', '07:00 am', '08:15 am', '05:00 pm', '07:00 pm'],
    Thursday: ['05:30 am', '07:30 am', '07:00 pm'], Friday: ['05:30 am', '07:30 am', '07:00 pm'],
    Saturday: ['05:30 am', '07:30 am', '07:00 pm']
};

