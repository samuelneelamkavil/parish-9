/* ===== app.js ===== */
/**
 * APPLICATION BOOTSTRAP
 * ---------------------------------------------------------------------------
 * Start-up order matters and is spelled out in startApp():
 *   database -> persistent storage -> PIN lock -> first-run data -> appearance -> parish/palette -> first screen
 */

/** Elements that get a short "press" animation on touch (Android has no hover state). */
var PRESSABLE_CLASSES = ['btn', 'att-toggle', 'selector-pill', 'checklist-item', 'meeting-att-btn', 'stat-card', 'qa-btn', 'tab-btn'];

function installTouchFeedback() {
    document.addEventListener('touchstart', function (e) {
        var el = e.target;
        for (var depth = 0; depth < 5 && el && el !== document.body; depth++, el = el.parentElement) {
            var cls = typeof el.className === 'string' ? el.className : '';
            if (PRESSABLE_CLASSES.some(function (c) { return cls.indexOf(c) >= 0; })) {
                el.style.transform = 'scale(0.95)';
                el.style.transition = 'transform 0.12s cubic-bezier(0.34,1.56,0.64,1)';
                setTimeout(function (node) { node.style.transform = ''; }, 160, el);
                return;
            }
        }
    }, { passive: true });
}

/* ══════════════════════════════════════════════════════════════════════════
   UPCOMING 5–7 DAY REMINDERS (BIRTHDAYS & YEAR PLAN EVENTS) + LOCAL ALERTS
   ══════════════════════════════════════════════════════════════════════════ */

function collectUpcomingItems(children, events, maxDays) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const items = [];

    (children || []).forEach(c => {
        if (!c || c.status !== 'active' || !c.dob) return;
        const m = String(c.dob).match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return;
        const bm = parseInt(m[2], 10) - 1, bd = parseInt(m[3], 10);
        let next = new Date(today.getFullYear(), bm, bd);
        if (next < today) next = new Date(today.getFullYear() + 1, bm, bd);
        const diff = Math.round((next - today) / 86400000);
        if (diff >= 0 && diff <= maxDays) {
            const turning = next.getFullYear() - parseInt(m[1], 10);
            items.push({
                kind: 'birthday',
                idKey: 'bday_' + c.id + '_' + next.getFullYear(),
                title: c.name + "'s Birthday",
                sub: (turning > 0 ? 'Turning ' + turning + ' · ' : '') + next.getDate() + ' ' + MONTHS[next.getMonth()].slice(0, 3),
                date: next,
                diff: diff
            });
        }
    });

    (events || []).forEach(ev => {
        if (!ev || !ev.date) return;
        const m = String(ev.date).match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return;
        const dt = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
        const diff = Math.round((dt - today) / 86400000);
        if (diff >= 0 && diff <= maxDays) {
            items.push({
                kind: 'event',
                idKey: 'ev_' + (ev.id || ev.title) + '_' + ev.date,
                title: ev.title || 'Parish Event',
                sub: (ev.time ? ev.time + ' · ' : '') + dt.getDate() + ' ' + MONTHS[dt.getMonth()].slice(0, 3) + (ev.place ? ' · ' + ev.place : ''),
                date: dt,
                diff: diff
            });
        }
    });

    return items.sort((a, b) => a.diff - b.diff || a.title.localeCompare(b.title));
}

function renderUpcomingReminders(children, events) {
    const card = document.getElementById('dashRemindersCard');
    const box = document.getElementById('dashReminders');
    if (!card || !box) return;
    const list = collectUpcomingItems(children, events, 7);
    if (!list.length) {
        card.style.display = 'none';
        box.innerHTML = '';
        return;
    }
    card.style.display = '';
    box.innerHTML = list.slice(0, 8).map(it => {
        const badgeCls = it.diff === 0 ? 'today' : (it.diff <= 2 ? 'soon' : '');
        const badgeTxt = it.diff === 0 ? 'Today!' : (it.diff === 1 ? 'Tomorrow' : 'In ' + it.diff + ' days');
        return '<div class="rem-row">' +
            '<div class="rem-ic ' + (it.kind === 'event' ? 'ev' : '') + '">' + (it.kind === 'birthday' ? '🎂' : '📅') + '</div>' +
            '<div class="rem-info"><div class="rem-title">' + esc(it.title) + '</div><div class="rem-sub">' + esc(it.sub) + '</div></div>' +
            '<span class="rem-pill ' + badgeCls + '">' + badgeTxt + '</span></div>';
    }).join('');
}

let _notifLastRun = 0;
async function scheduleUpcomingNotifications(children, events, interactive) {
    const LocalNotif = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications;
    if (!LocalNotif) {
        if (interactive) {
            const list = collectUpcomingItems(children, events, 7);
            toast(list.length ? list.length + ' upcoming reminder(s) shown on Home. Install the Android APK for phone notifications.' : 'No birthdays or events in the next 7 days.', 'info');
        }
        return;
    }
    if (!interactive && Date.now() - _notifLastRun < 60000) return;
    _notifLastRun = Date.now();
    try {
        let perm = await LocalNotif.checkPermissions();
        if (perm.display !== 'granted') {
            if (!interactive) return;
            perm = await LocalNotif.requestPermissions();
            if (perm.display !== 'granted') {
                toast('Notification permission denied in Android settings', 'warning');
                return;
            }
        }
        if (LocalNotif.createChannel) {
            await LocalNotif.createChannel({
                id: 'altar_boys_reminders',
                name: 'Birthdays & Year Plan',
                description: '5–7 day advance reminders for birthdays and parish events',
                importance: 4,
                visibility: 1,
                vibration: true
            });
        }
        const pending = await LocalNotif.getPending();
        if (pending && pending.notifications && pending.notifications.length) {
            await LocalNotif.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });
        }
        const upcoming = collectUpcomingItems(children, events, 45);
        const now = Date.now();
        const leadDays = [7, 5, 1, 0];
        const toSchedule = [];
        let nid = 1001;
        upcoming.forEach(it => {
            leadDays.forEach(lead => {
                if (toSchedule.length >= 46) return;
                const fire = new Date(it.date.getTime() - lead * 86400000);
                fire.setHours(8, 0, 0, 0);
                if (fire.getTime() <= now + 60000) return;
                const whenTxt = lead === 0 ? 'Today!' : (lead === 1 ? 'Tomorrow' : 'In ' + lead + ' days');
                toSchedule.push({
                    id: nid++,
                    channelId: 'altar_boys_reminders',
                    title: (it.kind === 'birthday' ? '🎂 ' : '📅 ') + it.title,
                    body: whenTxt + ' — ' + it.sub,
                    schedule: { at: fire }
                });
            });
        });
        if (interactive) {
            toSchedule.push({
                id: 9999,
                channelId: 'altar_boys_reminders',
                title: '🔔 Altar Boys Alerts Active!',
                body: toSchedule.length
                    ? (toSchedule.length + ' upcoming Birthday / Year Plan reminders scheduled (5–7 days ahead).')
                    : 'Notifications are working! Add child birthdays or Year Plan events to get 5–7 day reminders.',
                schedule: { at: new Date(Date.now() + 3000) }
            });
        }
        if (toSchedule.length) {
            await LocalNotif.schedule({ notifications: toSchedule });
        }
        if (interactive) {
            toast('Test alert arriving in 3 seconds! (' + Math.max(0, toSchedule.length - 1) + ' reminders scheduled)', 'success');
        }
    } catch (e) {
        if (interactive) toast('Could not schedule alerts: ' + e.message, 'warning');
    }
}

async function enableRemindersNow() {
    const children = (await dbGetAll('children')).map(normalizeChild).filter(c => c.status === 'active');
    const events = await dbGetAll('events');
    renderUpcomingReminders(children, events);
    await scheduleUpcomingNotifications(children, events, true);
}

/* ══════════════════════════════════════════════════════════════════════════
   DYNAMIC INTERACTIVE LIVE SPOTLIGHT ONBOARDING TOUR
   ══════════════════════════════════════════════════════════════════════════ */

const TUTORIAL_SLIDES = [
    {
        ic: '⛪',
        view: 'dashboard',
        target: '#heroCard',
        title: 'Home Dashboard & 7-Day Alerts',
        body: 'See active servers, monthly attendance, today\'s Masses, and upcoming Birthdays & Year Plan events 7 days ahead — all 100% offline.'
    },
    {
        ic: '👦',
        view: 'children',
        target: '#view-children .btn-primary',
        title: 'Create Child Profiles & Server IDs',
        body: 'Tap "+ Add Child" to create profiles with parent phones and consent, or bulk-import from Google Form / SurveyHeart (even Grid Checkboxes!). Each child gets a Server ID (AB01, AB02…).'
    },
    {
        ic: '📋',
        view: 'assignment',
        target: '#assignDayPills',
        title: 'Assign Mass Duties & Rosters',
        body: 'Pick any weekday or Sunday and assign altar servers to each Holy Qurbana. Export clean A4 Landscape Weekly & Sunday Duty Roster PDFs anytime.'
    },
    {
        ic: '✅',
        view: 'attendance',
        target: '#view-attendance .card',
        title: 'Fast Attendance Register',
        body: 'Mark Present, Absent, or Leave in One-Date or Whole-Month grid view with 30-step Undo and automatic draft saving so you never lose work.'
    },
    {
        ic: '📩',
        view: 'leave',
        target: '#lrCard',
        title: 'Leave & Online Form Requests',
        body: 'Parents submit leave via Google Form. Tap "Check now" whenever you are online to verify their phone number and Accept or Reject in one tap.'
    },
    {
        ic: '⚙️',
        view: 'settings',
        target: '#view-settings .card',
        title: 'Themes, PIN Lock & Offline Backup',
        body: 'Switch Light/Dark theme, set your Parish Photo, configure Online Leave, enable 5–7 day phone alerts, and replay this interactive tour anytime.'
    }
];
let _tutIdx = 0, _tutSpotEl = null;

function clearTutorialSpotlight() {
    if (_tutSpotEl) {
        _tutSpotEl.classList.remove('tut-spotlight');
        _tutSpotEl = null;
    }
}

function renderTutorialSlide() {
    clearTutorialSpotlight();
    const s = TUTORIAL_SLIDES[_tutIdx] || TUTORIAL_SLIDES[0];
    document.getElementById('tutStepTag').textContent = 'Step ' + (_tutIdx + 1) + ' of ' + TUTORIAL_SLIDES.length;
    document.getElementById('tutProgFill').style.width = Math.round(((_tutIdx + 1) / TUTORIAL_SLIDES.length) * 100) + '%';
    document.getElementById('tutIc').textContent = s.ic;
    document.getElementById('tutTitle').textContent = s.title;
    document.getElementById('tutBody').textContent = s.body;
    document.getElementById('tutBackBtn').style.visibility = _tutIdx === 0 ? 'hidden' : 'visible';
    document.getElementById('tutNextBtn').textContent = _tutIdx === TUTORIAL_SLIDES.length - 1 ? 'Start Using App ✓' : 'Next →';

    if (s.view && typeof navTo === 'function') {
        navTo(s.view);
    }
    setTimeout(function () {
        const el = s.target ? document.querySelector(s.target) : null;
        if (el) {
            _tutSpotEl = el;
            el.classList.add('tut-spotlight');
            try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
        }
    }, 120);
}

function openTutorial(force) {
    if (!force && localStorage.getItem('ab_tutorial_seen_v1')) return;
    _tutIdx = 0;
    document.getElementById('tutOverlay').classList.add('show');
    renderTutorialSlide();
}

function tutStep(dir) {
    if (_tutIdx + dir >= TUTORIAL_SLIDES.length) { closeTutorial(); return; }
    _tutIdx = Math.max(0, Math.min(TUTORIAL_SLIDES.length - 1, _tutIdx + dir));
    renderTutorialSlide();
}

function closeTutorial() {
    clearTutorialSpotlight();
    localStorage.setItem('ab_tutorial_seen_v1', '1');
    const el = document.getElementById('tutOverlay');
    if (el) el.classList.remove('show');
    if (typeof navTo === 'function' && currentView !== 'dashboard') {
        navTo('dashboard');
    }
}

/** Android hardware Back: close the top-most layer -> go Home -> leave the app. */
function installAndroidBackButton() {
    var AppPlugin = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.App;
    if (!AppPlugin || !AppPlugin.addListener) return;
    var isOpen = function (id, cls) { var el = document.getElementById(id); return !!(el && el.classList.contains(cls)); };

    AppPlugin.addListener('backButton', function () {
        if (isOpen('tutOverlay', 'show')) {
            closeTutorial();
        } else if (isOpen('lockScreen', 'show')) {
            if (LK.mode !== 'unlock') lkHide(); else if (AppPlugin.minimizeApp) AppPlugin.minimizeApp();
        } else if (WZ && isOpen('setupWizard', 'show')) {
            if (WZ.step > 0) wzBack();
            else if (WZ.mode === 'edit') wzCancel();
            else if (AppPlugin.minimizeApp) AppPlugin.minimizeApp();
        } else if (isOpen('modalOverlay', 'active')) {
            closeModal();
        } else if (currentView && currentView !== 'dashboard') {
            navTo('dashboard');
        } else {
            AppPlugin.exitApp();
        }
    });
}

function showStartupError(message) {
    const main = document.getElementById('appMain');
    if (main)
        main.innerHTML = '<div class="card" style="margin:24px auto;max-width:420px;text-align:center;color:var(--absent);font-size:var(--fs-3);line-height:1.6">' + message + '</div>';
}

async function startApp() {
    installTouchFeedback();
    installAndroidBackButton();

    if (!window.indexedDB && !(typeof getNativeSQLitePlugin === 'function' && getNativeSQLitePlugin())) {
        showStartupError('⚠️ This device does not support local storage.<br>Please use an up-to-date Chrome / Android WebView.');
        return;
    }
    try {
        await initStorageEngine();
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
        await lockInit();
        await initData();
        await runMigrations();                      /* bring stored data to the current shape (safety copy first) */
        if (typeof loadChildSchemaConfig === 'function') await loadChildSchemaConfig();
        if (typeof checkAcademicYearPromotion === 'function') await checkAcademicYearPromotion();
        await loadAppearance();                     /* theme + text size (needs the settings store) */
        var setupDone = await loadSetup();          /* parish name, Mass schedules, palette */
        refreshAppearanceCard();
        if (typeof refreshPromotionStatusUI === 'function') refreshPromotionStatusUI();
        if (!setupDone) openWizard('first');
        else setTimeout(function () { openTutorial(false); }, 400);
        renderDashboard();
    } catch (err) {
        console.error(err);
        showStartupError('⚠️ The app could not start.<br>Please restart it. Your saved data is not affected.');
        toast('Database error. Please restart the app.', 'error');
    }
}

document.addEventListener('DOMContentLoaded', startApp);

