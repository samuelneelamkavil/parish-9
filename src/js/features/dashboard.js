/* ===== features/dashboard.js ===== */
/**
 * HOME screen: greeting card with "Next up", today's Masses, three key numbers, who needs a follow-up.
 * Numbers come from the same attendance records as the reports; nothing is stored here.
 */

const CHURCH_ILLUSTRATION =
    '<svg viewBox="0 0 320 160" preserveAspectRatio="xMaxYMax slice" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M214 20v26M203 31h22"/><path d="M174 150V92l40-26 40 26v58"/><path d="M148 150h132"/><path d="M200 150v-30a14 14 0 0 1 28 0v30"/>' +
    '<path d="M254 150V104l24-16 22 16v46"/><path d="M262 150v-18h20v18"/><path d="M122 150V110l-20-14-20 14v40"/><circle cx="214" cy="84" r="7"/></svg>';

function greetingFor(date) {
    const h = date.getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** One "Next up" line (birthday or year-plan event). */
function nextUpRow(item) {
    if (item.kind === 'birthday') {
        const first = esc(item.child.name.split(/\s+/)[0]);
        const text = item.days === 0 ? 'Birthday today: <b>' + first + '</b> (' + item.turning + ')' : 'Next birthday: <b>' + first + '</b> · ' + daysLabel(item.days).toLowerCase();
        return '<div class="next-row"><span class="next-ic"><svg class="ic" viewBox="0 0 24 24"><use href="#i-gift"/></svg></span><span class="next-text">' + text + '</span>' +
            (item.child.phone1 && item.days === 0 ? '<button class="next-btn" onclick="sendMessage(\'' + item.child.id + '\',\'birthday\')">Wish</button>' : '') + '</div>';
    }
    return '<div class="next-row"><span class="next-ic"><svg class="ic" viewBox="0 0 24 24"><use href="#i-calendar"/></svg></span><span class="next-text"><b>' + esc(item.event.title) + '</b> · ' +
        (item.days === 0 ? 'today' : item.days === 1 ? 'tomorrow' : item.days + ' days to go') + '</span></div>';
}

function renderHero(children, events, photo) {
    const now = new Date();
    document.getElementById('heroHello').textContent = greetingFor(now);
    document.getElementById('heroParish').textContent = PNG();
    document.getElementById('heroDate').textContent = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const art = document.getElementById('heroArt');
    art.innerHTML = photo ? '' : CHURCH_ILLUSTRATION;
    art.style.backgroundImage = photo ? 'url(' + photo + ')' : '';
    document.getElementById('heroCard').classList.toggle('has-photo', !!photo);
    const items = nextUpItems(events, children.filter(c => (c.status || 'active') === 'active'), now);
    document.getElementById('nextUp').innerHTML = items.length
        ? items.map(nextUpRow).join('')
        : '<div class="next-row"><span class="next-ic"><svg class="ic" viewBox="0 0 24 24"><use href="#i-calendar"/></svg></span><span class="next-text">No events planned. <a href="#" onclick="navTo(\'events\');return false">Add the year plan</a></span></div>';
}

/** One of the three coloured tiles inside the greeting card. */
function heroTile(kind, icon, value, label, onclick) {
    return '<button class="hero-tile tile-' + kind + '" onclick="' + onclick + '"><span class="tile-ic"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-' + icon + '"/></svg></span>' +
        '<span class="tile-val">' + value + '</span><span class="tile-label">' + label + '</span></button>';
}

/** Duty roster: opens Reports directly in Monthly mode with the Roster panel expanded. */
function openDutyRoster() {
    if (typeof pendingOpenRoster !== 'undefined')
        pendingOpenRoster = true;
    reportMode = 'monthly';
    navTo('reports');
}

function openAssignForMass(day, time) {
    assignDay = day;
    assignTime = time;
    navTo('assignment');
}

function todaysMassesHTML(masses, assignments, children, now, todayAtt) {
    const day = DAYS[now.getDay()], times = masses[day] || [];
    if (!times.length) return '<div class="text-muted text-sm">No Mass scheduled today.</div>';
    const attList = Array.isArray(todayAtt) ? todayAtt : [];
    return times.map(time => {
        const assigned = assignments.filter(a => a.day === day && a.mt === time);
        const cids = assigned.map(a => a.cid);
        const names = assigned.map(a => {
            const c = children.find(x => x.id === a.cid);
            return c ? (a.isHeadBoy ? '<span title="Head boy">👑</span> ' : '') + esc(c.name) : '';
        }).filter(Boolean);
        const slotAtt = attList.filter(a => cids.includes(a.cid) && (a.mt === time || a.status === 'leave'));
        const markedCnt = slotAtt.filter(a => a.status === 'present' || a.status === 'absent').length;
        const leaveCnt = slotAtt.filter(a => a.status === 'leave').length;
        let badges = '';
        if (leaveCnt > 0) badges += '<span class="chip chip-blue" style="padding:2px 7px;font-size:10.5px;margin-left:4px">Leave ' + leaveCnt + '</span>';
        if (markedCnt > 0) badges += '<span class="chip chip-green" style="padding:2px 7px;font-size:10.5px;margin-left:4px">✓ Marked</span>';
        const hasServers = names.length > 0;
        const clickFn = hasServers
            ? 'takeAttendance(\'' + day + '\',\'' + esc(time) + '\')'
            : 'openAssignForMass(\'' + day + '\',\'' + esc(time) + '\')';
        return '<div class="tmr" onclick="' + clickFn + '" style="cursor:pointer"><span class="tmr-time">' + esc(time) + '</span><span class="tmr-names">' + (hasServers ? names.join(', ') : '<span style="color:var(--ink-p);font-weight:600;font-size:var(--fs-1)">+ Assign servers</span>') + '</span>' + badges + '<span style="color:var(--t3);font-weight:700;margin-left:6px">›</span></div>';
    }).join('');
}

async function renderDashboard() {
    const children = (await dbGetAll('children')).map(normalizeChild), attendance = await dbGetAll('attendance');
    const assignments = await dbGetAll('assignments'), masses = await getMasses(), events = await dbGetAll('events');
    const now = new Date(), month = now.getMonth() + 1, year = now.getFullYear(), todayISO = fmtDateISO(now);
    const active = children.filter(c => c.status === 'active');
    const massThisMonth = attendance.filter(a => a.type === 'mass' && a.month === month && a.year === year);
    const todayMassAtt = attendance.filter(a => a.type === 'mass' && a.date === todayISO);
    const presentOf = rows => rows.filter(a => a.status === 'present').length;
    const massPct = massThisMonth.length ? Math.round(presentOf(massThisMonth) / massThisMonth.length * 100) : 0;

    const scored = active.map(c => {
        const rows = massThisMonth.filter(a => a.cid === c.id);
        return { id: c.id, name: c.name, phone1: c.phone1, total: rows.length, pct: rows.length ? Math.round(presentOf(rows) / rows.length * 100) : 0 };
    });
    const needsFollowUp = scored.filter(s => s.total > 0 && s.pct < 50).sort((a, b) => a.pct - b.pct);

    renderHero(children, events, await getSetting('parishPhoto', ''));
    renderUpcomingReminders(active, events);
    setTimeout(function () { scheduleUpcomingNotifications(active, events, false); }, 1500);
    document.getElementById('dashTodayMasses').innerHTML = active.length
        ? todaysMassesHTML(masses, assignments, children, now, todayMassAtt)
        : '<div style="display:flex;flex-direction:column;gap:8px;padding:4px 0">' +
          '<div class="text-sm text-muted">Welcome! Get started in 2 quick steps:</div>' +
          '<div class="data-grid-2">' +
          '<button type="button" class="btn btn-primary btn-sm" onclick="navTo(\'children\');openChildModal()">① Add Child</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="openDataTab(\'import\')">② Import CSV</button>' +
          '</div></div>';
    document.getElementById('heroTiles').innerHTML =
        heroTile('green', 'users', active.length, 'Active servers', "navTo('children')") +
        heroTile('blue', 'church', massPct + '%', 'Mass attendance', "navTo('attendance')") +
        heroTile('amber', 'alert', needsFollowUp.length, 'Need follow-up', needsFollowUp.length ? "document.getElementById('dashFollowCard').scrollIntoView({behavior:'smooth'})" : "navTo('reports')");

    const followCard = document.getElementById('dashFollowCard');
    followCard.style.display = needsFollowUp.length ? '' : 'none';
    document.getElementById('dashFollow').innerHTML = needsFollowUp.slice(0, 4).map(s =>
        '<div class="tar"><span class="tar-name">' + esc(s.name) + '</span><span class="tar-pct" style="color:var(--late)">' + s.pct + '%</span>' +
        (s.phone1 ? '<button type="button" class="icon-btn" style="width:28px;height:28px;margin-left:6px" aria-label="Message parent of ' + esc(s.name) + '" onclick="sendMessage(\'' + s.id + '\',\'absence\')"><svg class="ic" viewBox="0 0 24 24"><use href="#i-message"/></svg></button>' : '') +
        '</div>').join('') +
        (needsFollowUp.length > 4 ? '<div class="text-muted text-sm mt-8">+ ' + (needsFollowUp.length - 4) + ' more in Reports</div>' : '');

    const top = scored.filter(s => s.total > 0).sort((a, b) => b.pct - a.pct).slice(0, 5);
    document.getElementById('dashTopAttendees').innerHTML = top.length
        ? top.map((s, i) => '<div class="tar"><span class="tar-medal">' + ['🥇', '🥈', '🥉', '', ''][i] + '</span><span class="tar-name">' + esc(s.name) + '</span><span class="tar-pct" style="color:' +
            (s.pct >= 75 ? 'var(--present)' : s.pct >= 50 ? 'var(--late)' : 'var(--absent)') + '">' + s.pct + '%</span></div>').join('')
        : '<div class="text-muted text-sm">No attendance recorded this month yet.</div>';

    checkBackupBanner();
}

function dismissBackupBanner(e) {
    if (e) e.stopPropagation();
    try { sessionStorage.setItem('ab_bk_dismissed', '1'); } catch (_) {}
    const banner = document.getElementById('backupBanner'), main = document.getElementById('appMain');
    if (banner) banner.classList.remove('show');
    if (main) main.classList.remove('has-banner');
}

async function checkBackupBanner() {
    const children = await dbGetAll('children');
    const banner = document.getElementById('backupBanner'), main = document.getElementById('appMain');
    let dismissed = false;
    try { dismissed = sessionStorage.getItem('ab_bk_dismissed') === '1'; } catch (_) {}
    if (!children.length || dismissed) {
        banner.classList.remove('show');
        main.classList.remove('has-banner');
        return;
    }
    const last = await getSetting('lastBackup', null);
    const overdue = !last || (Date.now() - last) > 7 * 24 * 60 * 60 * 1000;
    banner.classList.toggle('show', overdue);
    main.classList.toggle('has-banner', overdue);
}

