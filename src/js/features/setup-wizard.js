/* ===== features/setup-wizard.js ===== */
/**
 * First-run and edit setup wizard (parish, Mass schedules, palette).
 */

var WZ = null; // active wizard state (null when closed)

function wzClone(o) {
    return JSON.parse(JSON.stringify(o));
}

function openWizard(mode) {
    WZ = {
        mode: mode, step: 0, tab: 0, parish: wzClone(PARISH), sched: wzClone(SCHED.list), active: SCHED.active, palette: PAL_ID, saved: PAL_ID
    };
    if (!WZ.sched.length || WZ.sched[0].id !== 'regular')
        WZ.sched.unshift({
            id: 'regular', name: 'Regular Schedule', days: {}
        });
    document.getElementById('setupWizard').classList.add('show');
    wzRender();
}

function wzErr(m) {
    var e = document.getElementById('wzErr');
    e.textContent = m || '';
    e.classList.toggle('show', !!m);
}

function wzRender() {
    var W = WZ, st = W.step, body = document.getElementById('wzBody'), sc = body.scrollTop;
    document.getElementById('wzTtl').textContent = W.mode === 'first' ? 'Welcome \u2014 let\u2019s set up' : 'Parish setup';
    document.getElementById('wzSub').textContent = 'Step ' + (st + 1) + ' of 4 \u00B7 ' + ['Parish', 'Mass times', 'Colours', 'Review'][st];
    document.getElementById('wzX').style.display = W.mode === 'edit' ? '' : 'none';
    document.getElementById('wzProg').innerHTML = [0, 1, 2, 3].map(function (i) {
        return '<i class="' + (i <= st ? 'on' : '') + '"></i>';
    }).join('');
    body.innerHTML = [wzParishHTML, wzSchedHTML, wzPalHTML, wzReviewHTML][st]();
    document.getElementById('wzBack').style.visibility = st === 0 ? 'hidden' : 'visible';
    document.getElementById('wzNext').textContent = st === 3 ? (W.mode === 'first' ? '\u2713 Finish setup' : '\u2713 Save changes') : 'Next \u2192';
    body.scrollTop = sc;
    wzErr('');
}

function wzParishHTML() {
    var p = WZ.parish, h = '<h3>Your parish</h3><p class="wz-p">This name appears in the app header, reports, PDFs and backups. You can change anything later in Data \u2192 Parish setup.</p>';
    h += '<label class="wz-l">Parish / Church name *</label><input class="wz-in" id="wzName" maxlength="60" value="' + esc(p.name) + '" oninput="WZ.parish.name=this.value" placeholder="e.g. St. Mary\u2019s Church">';
    h += '<label class="wz-l">Group name</label><input class="wz-in" maxlength="30" value="' + esc(p.group) + '" oninput="WZ.parish.group=this.value" placeholder="Altar Boys">';
    h += '<label class="wz-l">Place / Diocese (optional)</label><input class="wz-in" maxlength="80" value="' + esc(p.place || '') + '" oninput="WZ.parish.place=this.value">';
    h += '<label class="wz-l">Contact (optional)</label><input class="wz-in" maxlength="80" value="' + esc(p.contact || '') + '" oninput="WZ.parish.contact=this.value" placeholder="Phone or e-mail">';
    if (WZ.mode === 'first')
        h += '<div style="margin-top:22px;text-align:center"><div class="wz-p" style="margin-bottom:2px">Already have a backup file?</div><button class="wz-lnk" onclick="document.getElementById(\'wzRestoreFile\').click()">Restore from a backup instead</button><input type="file" id="wzRestoreFile" accept=".json" style="display:none" onchange="handleRestore(event)"></div>';
    return h;
}

function wzSchedHTML() {
    var W = WZ, s = W.sched[W.tab], h = '<h3>Mass times</h3><p class="wz-p">Add every Mass time for each day. Registers, assignments, the dashboard and rosters will follow this schedule.</p><div class="wz-tabs">';
    W.sched.forEach(function (x, i) {
        h += '<button class="wz-tab' + (i === W.tab ? ' on' : '') + '" onclick="wzTab(' + i + ')">' + esc(i === 0 ? 'Regular' : (x.name || 'Special')) + (W.active === x.id ? ' \u25CF' : '') + '</button>';
    });
    h += '<button class="wz-tab add" onclick="wzAddSpecial()">\uFF0B Special</button></div>';
    if (W.tab > 0)
        h += '<label class="wz-l">Special schedule name</label><input class="wz-in" maxlength="40" value="' + esc(s.name) + '" oninput="WZ.sched[WZ.tab].name=this.value" placeholder="e.g. Lent, Christmas Novena, Parish Feast">';
    h += '<div class="wz-hint">' + (W.tab === 0 ? 'Your normal weekly schedule.' : 'A different weekly timetable you can switch on for a season or feast.') + (W.active === s.id ? ' <b>(in use now)</b>' : '') + '</div>';
    DAYS.forEach(function (d) {
        var t = s.days[d] || [];
        h += '<div class="wz-day"><div class="wz-dh"><b>' + d + '</b>' + (t.length ? '' : '<span class="wz-no">No Mass</span>') + '</div>';
        if (t.length)
            h += '<div class="wz-chips">' + t.map(function (x, i) {
                return '<span class="wz-chip">' + esc(x) + '<button onclick="wzDelTime(\'' + d + '\',' + i + ')" aria-label="Remove ' + esc(x) + '">\u2715</button></span>';
            }).join('') + '</div>';
        h += '<div class="wz-add"><input type="time" id="wzT_' + d + '"><button class="wz-plus" onclick="wzAddTime(\'' + d + '\')">Add</button>' + (t.length ? '<button class="wz-lnk" onclick="wzCopyDay(\'' + d + '\')">Same on all days</button>' : '') + '</div></div>';
    });
    if (W.tab > 0)
        h += '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="wz-lnk" onclick="wzCopyFromRegular()">Copy times from Regular</button><button class="wz-lnk" style="color:var(--absent)" onclick="wzDelSpecial()">Delete this schedule</button></div>';
    h += '<div class="wz-act"><div class="wz-l" style="margin-top:0">Schedule in use right now</div>';
    W.sched.forEach(function (x) {
        h += '<label class="wz-radio"><input type="radio" name="wzAct"' + (W.active === x.id ? ' checked' : '') + ' onchange="WZ.active=\'' + x.id + '\';wzRender()"> ' + esc(x.id === 'regular' ? 'Regular' : (x.name || 'Special')) + '</label>';
    });
    return h + '<div class="wz-hint" style="margin-bottom:0">You can switch schedules any time from Data \u2192 Parish setup. Saved attendance for other schedules is never deleted.</div></div>';
}

function wzTab(i) {
    WZ.tab = i;
    wzRender();
}

function wzAddSpecial() {
    var n = WZ.sched.length;
    WZ.sched.push({
        id: 'sp' + Date.now(), name: 'Special Schedule ' + n, days: wzClone(WZ.sched[0].days)
    });
    WZ.tab = WZ.sched.length - 1;
    wzRender();
}

async function wzDelSpecial() {
    var s = WZ.sched[WZ.tab];
    if (WZ.tab === 0 || !(await askConfirm('Delete the schedule "' + (s.name || 'Special') + '"?')))
        return;
    if (WZ.active === s.id)
        WZ.active = 'regular';
    WZ.sched.splice(WZ.tab, 1);
    WZ.tab = 0;
    wzRender();
}

async function wzCopyFromRegular() {
    if (!(await askConfirm('Replace this schedule\u2019s times with the Regular times?')))
        return;
    WZ.sched[WZ.tab].days = wzClone(WZ.sched[0].days);
    wzRender();
}

function wzSortDay(a) {
    a.sort(function (x, y) {
        return timeToMins(x) - timeToMins(y);
    });
}

function wzAddTime(d) {
    var el = document.getElementById('wzT_' + d), t = fmtMassTime(el.value);
    if (!t) {
        wzErr('Pick a time first, then press Add.');
        return;
    }
    var s = WZ.sched[WZ.tab], a = s.days[d] = s.days[d] || [];
    if (a.indexOf(t) >= 0) {
        wzErr(d + ' already has ' + t);
        return;
    }
    a.push(t);
    wzSortDay(a);
    wzRender();
}

function wzDelTime(d, i) {
    var a = WZ.sched[WZ.tab].days[d];
    a.splice(i, 1);
    wzRender();
}

function wzCopyDay(d) {
    var s = WZ.sched[WZ.tab], src = (s.days[d] || []).slice();
    DAYS.forEach(function (x) {
        if (x !== d)
            s.days[x] = src.slice();
    });
    wzRender();
}

function wzPalHTML() {
    var h = '<h3>Choose your colours</h3><p class="wz-p">Tap a palette to preview it instantly. It styles the whole app: header, buttons, cards, charts and attendance highlights.</p><div class="wz-pals">';
    PALETTES.forEach(function (P) {
        var m = paletteTokens(P.id, 'light');
        h += '<button class="wz-pal' + (WZ.palette === P.id ? ' on' : '') + '" style="--pc:' + m['--gold-mid'] + ';--pcg:rgba(' + m['--p-rgb'] + ',.2)" onclick="wzPickPal(\'' + P.id + '\')"><b>' + esc(P.name) + '</b><span class="d">' + esc(P.note || P.d || '') + '</span><div class="wz-sw"><i style="background:' + m['--gold-night'] + '"></i><i style="background:' + m['--gold-mid'] + '"></i><i style="background:' + m['--crimson-mid'] + '"></i><i style="background:' + m['--blue-mid'] + '"></i><i style="background:' + m['--parchment'] + '"></i></div><div class="wz-ind"><em style="background:var(--present-bg);color:var(--present)">P</em><em style="background:var(--absent-bg,var(--absent-bg));color:var(--absent)">A</em><em style="background:' + m['--purple-pale'] + ';color:' + m['--leave-fg'] + '">L</em></div></button>';
    });
    return h + '</div>';
}

function wzPickPal(id) {
    WZ.palette = id;
    applyPalette(id);
    wzRender();
}

function wzReviewHTML() {
    var W = WZ, p = W.parish, act = W.sched.filter(function (x) {
        return x.id === W.active;
    })[0] || W.sched[0], P = PALETTES.filter(function (x) {
        return x.id === W.palette;
    })[0], h = '<h3>Review</h3><p class="wz-p">Check everything, then save. Existing children, assignments and attendance are kept.</p>';
    h += '<div class="wz-sum"><b>' + esc((p.name || '').trim()) + '</b> \u00B7 ' + esc((p.group || 'Altar Boys')) + (p.place ? '<br>' + esc(p.place) : '') + (p.contact ? '<br>' + esc(p.contact) : '') + '</div>';
    h += '<div class="wz-sum"><b>Mass schedule in use: ' + esc(act.id === 'regular' ? 'Regular' : act.name) + '</b>';
    DAYS.forEach(function (d) {
        var t = act.days[d] || [];
        h += '<br>' + d.substring(0, 3) + ': ' + (t.length ? esc(t.join(' \u00B7 ')) : '<span style="color:var(--t3)">no Mass</span>');
    });
    if (W.sched.length > 1)
        h += '<br><br>Other saved schedules: ' + W.sched.filter(function (x) {
            return x.id !== act.id;
        }).map(function (x) {
            return esc(x.id === 'regular' ? 'Regular' : x.name);
        }).join(', ');
    h += '</div><div class="wz-sum"><b>Colours:</b> ' + esc(P.name) + '</div>';
    if (/[^\x00-\u00FF]/.test(p.name + p.group))
        h += '<div class="wz-p">Note: PDF rosters print only Latin characters of the parish name; the app screens, CSV and reports show it in full.</div>';
    return h;
}

function wzCount(s) {
    var n = 0;
    DAYS.forEach(function (d) {
        n += (s.days[d] || []).length;
    });
    return n;
}

function wzValidate(step) {
    var W = WZ;
    if (step === 0) {
        if (!(W.parish.name || '').trim())
            return 'Please enter the parish or church name.';
    }
    if (step === 1) {
        if (!wzCount(W.sched[0]))
            return 'Add at least one Mass time to the Regular schedule.';
        for (var i = 1; i < W.sched.length; i++) {
            if (!(W.sched[i].name || '').trim())
                return 'Give every special schedule a name.';
            if (!wzCount(W.sched[i]))
                return '\u201C' + W.sched[i].name + '\u201D has no Mass times. Add some or delete it.';
        }
    }
    return '';
}

function wzNext() {
    var e = wzValidate(WZ.step);
    if (e) {
        wzErr(e);
        return;
    }
    if (WZ.step < 3) {
        WZ.step++;
        wzRender();
    } else
        wzFinish();
}

function wzBack() {
    if (WZ.step > 0) {
        WZ.step--;
        wzRender();
    }
}

function wzCancel() {
    if (!WZ || WZ.mode !== 'edit')
        return;
    applyPalette(WZ.saved);
    document.getElementById('setupWizard').classList.remove('show');
    WZ = null;
}

async function wzFinish() {
    var W = WZ, btn = document.getElementById('wzNext');
    for (var s0 = 0; s0 < 2; s0++) {
        var e = wzValidate(s0);
        if (e) {
            W.step = s0;
            wzRender();
            wzErr(e);
            return;
        }
    }
    var list = W.sched.map(function (x) {
        var d = {};
        DAYS.forEach(function (k) {
            var a = (x.days[k] || []).slice();
            if (a.length) {
                wzSortDay(a);
                d[k] = a;
            }
        });
        return {
            id: x.id, name: x.id === 'regular' ? 'Regular Schedule' : (x.name || '').trim(), days: d
        };
    });
    var act = list.filter(function (x) {
        return x.id === W.active;
    })[0] || list[0];
    try {
        var asg = await dbGetAll('assignments'), att = (await dbGetAll('attendance')).filter(function (a) {
            return a.type === 'mass';
        }), used = {};
        asg.concat(att).forEach(function (r) {
            if (r.day && r.mt) {
                var k = r.day + '|' + String(r.mt).trim().toLowerCase();
                used[k] = (used[k] || 0) + 1;
            }
        });
        var lost = Object.keys(used).filter(function (k) {
            var p = k.split('|');
            return (act.days[p[0]] || []).map(function (t) {
                return t.toLowerCase();
            }).indexOf(p[1]) < 0;
        });
        if (lost.length && !(await askConfirm(lost.length + ' saved Mass slot' + (lost.length > 1 ? 's' : '') + ' (e.g. ' + lost.slice(0, 4).map(function (k) {
            return k.replace('|', ' ');
        }).join(', ') + ') are not in the schedule you chose.\n\nTheir assignments and attendance are kept safely and reappear if you add that time back.\n\nContinue?')))
            return;
        btn.disabled = true;
        var parish = {
            name: (W.parish.name || '').trim(), group: ((W.parish.group || '').trim() || 'Altar Boys'), place: (W.parish.place || '').trim(), contact: (W.parish.contact || '').trim()
        };
        await dbPutMany({
            settings: [{
                    id: 'parish', value: parish
                }, {
                    id: 'palette', value: W.palette
                }, {
                    id: 'schedules', value: {
                        active: act.id, list: list
                    }
                }, {
                    id: 'setupDone', value: true
                }], masses: [{
                    id: 'default', data: act.days
                }]
        });
        PARISH = parish;
        SCHED = {
            active: act.id, list: list
        };
        PAL_ID = W.palette;
        applyPalette(PAL_ID);
        applyParish();
        var first = W.mode === 'first';
        await auditLog('SETUP', first ? 'First-time setup' : 'Setup edited');
        assignDay = assignTime = attDay = attTime = '';
        regState = {};
        var mc = document.getElementById('massAttContent');
        if (mc)
            mc.innerHTML = '';
        document.getElementById('setupWizard').classList.remove('show');
        WZ = null;
        btn.disabled = false;
        navTo('dashboard');
        toast(first ? 'Setup complete \uD83D\uDE4F' : 'Setup saved', 'success');
        if (first && typeof openTutorial === 'function') setTimeout(function () { openTutorial(false); }, 450);
    } catch (err) {
        btn.disabled = false;
        wzErr('Could not save: ' + err.message);
    }
}

