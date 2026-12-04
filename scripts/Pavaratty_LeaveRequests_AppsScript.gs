/**
 * Pavaratty Parish Altar Boys — Online Leave Requests Bridge (v9.0)
 * Connects Google Form -> Google Sheet -> Pavaratty Altar Boys App.
 *
 * ONE-TIME SETUP:
 * 1. Open the Google Sheet linked to your Leave Request Google Form.
 * 2. Click Extensions -> Apps Script. Delete any existing code and paste this file.
 * 3. Change SECRET_KEY below to your own password (letters/numbers/hyphens, no spaces)
 *    — e.g. 'PAVARATTY-2026' — and enter the EXACT same key in the app's
 *    Settings -> Online Leave Requests.
 * 4. Click Deploy -> New deployment -> Select type: Web app
 *      Execute as:        Me
 *      Who has access:    Anyone   (IMPORTANT: must be "Anyone", not "Anyone with Google account")
 *    Click Deploy, authorise permissions, copy the Web app URL (ends in /exec),
 *    and paste it into the app's Settings -> Online Leave Requests.
 *
 * NOTE: Whenever you edit this script later, click:
 *   Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy
 *
 * Recommended Google Form Fields (in any order — matched automatically):
 *   1. Server ID          (Short answer, e.g. AB07)
 *   2. Child Name         (Short answer — optional fallback if parent forgets Server ID)
 *   3. Parent Phone       (Short answer — 10-digit WhatsApp/mobile number)
 *   4. Date of Mass       (Date picker)
 *   5. Mass Time          (Dropdown: 5:30 AM, 7:00 AM, 7:30 AM, 10:00 AM, 5:00 PM, 7:00 PM)
 *   6. Reason for Leave   (Short answer — optional)
 * (Day of week is calculated automatically from Date of Mass, so no Day field is needed.)
 */

var SECRET_KEY = 'PAVARATTY-2026';

// Leave empty if opened via Extensions -> Apps Script from INSIDE the response Sheet.
// Only paste the Sheet ID here if you created a standalone Apps Script project.
var SHEET_ID = '';

var FIELD_HINTS = {
  serverId: ['server id', 'serverid', 'server-id', 'id number', 'reg no', 'regno', 'code', 'id'],
  child: ['child', 'student', 'boy', 'name', 'കുട്ടി', 'പേര്'],
  phone: ['phone', 'mobile', 'whatsapp', 'contact', 'ഫോൺ', 'മൊബൈൽ', 'നമ്പർ'],
  date: ['date', 'തീയതി'],
  day: ['day', 'ദിവസം'],
  time: ['mass time', 'time', 'mass', 'സമയം', 'കുർബാന'],
  reason: ['reason', 'note', 'remarks', 'കാരണം']
};

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    if ((params.key || '').trim() !== SECRET_KEY) {
      return jsonOut({ ok: false, error: 'bad key' });
    }
    var action = (params.action || 'pending').toLowerCase().trim();
    if (action === 'pending') {
      return jsonOut({ ok: true, items: readPending_() });
    }
    if (action === 'mark') {
      return jsonOut(markRow_(params.row, params.status || 'accepted'));
    }
    return jsonOut({ ok: false, error: 'unknown action' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message || err) });
  }
}

function sheet_() {
  var ss = SHEET_ID
    ? SpreadsheetApp.openById(SHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Could not open the spreadsheet — set SHEET_ID near the top of this script.');
  }
  return ss.getSheets()[0];
}

/**
 * Matches sheet header text to FIELD_HINTS.
 * Short ASCII words (<= 4 chars like "id" or "day") match whole words only
 * so "Did you..." never matches "id". Malayalam and longer phrases match anywhere.
 */
function columnMap_(headers) {
  var map = {};
  headers.forEach(function (h, i) {
    var low = String(h || '').toLowerCase().trim();
    if (!low || low === 'timestamp' || low === 'status' || low === 'processed on') return;
    var words = low.split(/[^a-z0-9]+/).filter(Boolean);
    Object.keys(FIELD_HINTS).forEach(function (key) {
      if (map[key] !== undefined) return;
      var hit = FIELD_HINTS[key].some(function (w) {
        var isShortAscii = /^[a-z0-9]+$/.test(w) && w.length <= 4;
        return isShortAscii ? words.indexOf(w) > -1 : low.indexOf(w) > -1;
      });
      if (hit) map[key] = i;
    });
  });
  return map;
}

function statusColumns_(sh, headers) {
  var statusCol = headers.indexOf('Status');
  var whenCol = headers.indexOf('Processed on');
  var lastCol = sh.getLastColumn();
  if (statusCol === -1) {
    sh.getRange(1, lastCol + 1).setValue('Status');
    statusCol = lastCol;
    lastCol++;
  }
  if (whenCol === -1) {
    sh.getRange(1, lastCol + 1).setValue('Processed on');
    whenCol = lastCol;
  }
  return { statusCol: statusCol, whenCol: whenCol };
}

function formatDateCell_(val, tz) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

function formatTimeCell_(val, tz) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz, 'h:mm a');
  }
  return String(val || '').trim();
}

function formatPhoneCell_(rawVal, displayVal) {
  var disp = String(displayVal || '').trim();
  if (disp && !/[eE][+-]?\d+$/.test(disp)) {
    return disp.replace(/\.0+$/, '');
  }
  if (typeof rawVal === 'number' && isFinite(rawVal)) {
    return Math.round(rawVal).toFixed(0);
  }
  return String(rawVal || '').trim().replace(/\.0+$/, '');
}

function readPending_() {
  var sh = sheet_();
  var range = sh.getDataRange();
  var values = range.getValues();
  if (values.length < 2) return [];
  var displayValues = range.getDisplayValues();

  var headers = values[0];
  var fmap = columnMap_(headers);
  var sc = statusColumns_(sh, headers);
  var tz = Session.getScriptTimeZone();
  var out = [];

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var dRow = displayValues[r] || [];
    var status = String(row[sc.statusCol] || '').trim();
    if (status) continue; // already accepted or rejected

    var dateVal = fmap.date !== undefined ? row[fmap.date] : '';
    var dayStr = fmap.day !== undefined ? String(row[fmap.day] || '').trim() : '';
    if (!dayStr && dateVal instanceof Date && !isNaN(dateVal.getTime())) {
      dayStr = Utilities.formatDate(dateVal, tz, 'EEEE');
    }

    var item = {
      row: r + 1,
      serverId: fmap.serverId !== undefined ? String(row[fmap.serverId] || '').trim().toUpperCase() : '',
      child: fmap.child !== undefined ? String(row[fmap.child] || '').trim() : '',
      phone: fmap.phone !== undefined ? formatPhoneCell_(row[fmap.phone], dRow[fmap.phone]) : '',
      date: formatDateCell_(dateVal, tz),
      day: dayStr,
      time: fmap.time !== undefined ? formatTimeCell_(row[fmap.time], tz) : '',
      reason: fmap.reason !== undefined ? String(row[fmap.reason] || '').trim() : ''
    };

    // Skip blank rows
    if (!item.serverId && !item.child && !item.date) continue;
    out.push(item);
  }
  return out;
}

function markRow_(rowStr, status) {
  var row = parseInt(rowStr, 10);
  var cleanStatus = String(status || '').toLowerCase().trim();
  if (!row || row < 2) return { ok: false, error: 'bad row' };
  if (cleanStatus !== 'accepted' && cleanStatus !== 'rejected') {
    return { ok: false, error: 'bad status' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_();
    if (row > sh.getLastRow()) return { ok: false, error: 'row out of range' };
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var sc = statusColumns_(sh, headers);
    sh.getRange(row, sc.statusCol + 1).setValue(cleanStatus);
    sh.getRange(row, sc.whenCol + 1).setValue(new Date());
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
