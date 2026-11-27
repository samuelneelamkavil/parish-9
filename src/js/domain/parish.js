/* ===== domain/parish.js ===== */
/**
 * Parish identity and Mass schedules. The ACTIVE schedule is mirrored into the Mass record so every feature reads one source of truth.
 */

/* ═══ PARISH SETUP · MASS SCHEDULES · COLOUR PALETTES ═══
   The ACTIVE schedule is written to the existing 'masses' record, so every screen that already reads
   getMasses() (Assign, Register, Dashboard, Rosters…) follows the configured schedule automatically. */
var PARISH = {
    name: 'Pavaratty Parish', group: 'Altar Boys', place: '', contact: ''
};

var SCHED = {
    active: 'regular', list: []
};

function PN() {
    return (PARISH.name || '').trim() || 'Parish';
}

function PNG() {
    return PN() + ' ' + ((PARISH.group || '').trim() || 'Altar Boys');
}

function PSLUG() {
    return PN().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Parish';
}

function massDays(m) {
    var r = DAYS.filter(function (d) {
        return m && m[d] && m[d].length;
    });
    return r.length ? r : DAYS;
}

function applyParish() {
    document.title = '\u271D ' + PNG();
    var a = document.getElementById('hdrName');
    if (a)
        a.textContent = PN();
    var act = SCHED.list.filter(function (x) {
        return x.id === SCHED.active;
    })[0], b = document.getElementById('hdrSub');
    if (b)
        b.textContent = ((PARISH.group || '').trim() || 'Altar Boys') + ' Manager' + (act && act.id !== 'regular' ? ' \u00B7 ' + act.name : '');
    var l = document.getElementById('lockParish');
    if (l)
        l.textContent = PN();
    parishCardRefresh();
}

function parishCardRefresh() {
    var e = document.getElementById('parishSummary');
    if (!e)
        return;
    var act = SCHED.list.filter(function (x) {
        return x.id === SCHED.active;
    })[0], P = PALETTES.filter(function (x) {
        return x.id === PAL_ID;
    })[0] || PALETTES[0];
    e.innerHTML = '<b>' + esc(PN()) + '</b><br>Mass schedule in use: ' + esc(act ? (act.id === 'regular' ? 'Regular' : act.name) : 'Regular') + (SCHED.list.length > 1 ? ' (' + SCHED.list.length + ' schedules saved)' : '') + '<br>Colours: ' + esc(P.name);
}

async function loadSetup() {
    var p = await getSetting('parish', null);
    if (p)
        PARISH = Object.assign(PARISH, p);
    PAL_ID = await getSetting('palette', 'sanctuary');
    if (!PALETTES.some(function (x) { return x.id === PAL_ID; }))
        PAL_ID = PALETTES[0].id;
    var sc = await getSetting('schedules', null);
    if (sc && sc.list && sc.list.length)
        SCHED = sc;
    else {
        var m = await getMasses();
        SCHED = {
            active: 'regular', list: [{
                    id: 'regular', name: 'Regular Schedule', days: JSON.parse(JSON.stringify(m))
                }]
        };
    }
    applyPalette(PAL_ID);
    applyParish();
    return await getSetting('setupDone', false);
}

