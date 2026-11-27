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

/** Android hardware Back: close the top-most layer -> go Home -> leave the app. */
function installAndroidBackButton() {
    var AppPlugin = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.App;
    if (!AppPlugin || !AppPlugin.addListener) return;
    var isOpen = function (id, cls) { return document.getElementById(id).classList.contains(cls); };

    AppPlugin.addListener('backButton', function () {
        if (isOpen('lockScreen', 'show')) {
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
        await loadAppearance();                     /* theme + text size (needs the settings store) */
        var setupDone = await loadSetup();          /* parish name, Mass schedules, palette */
        refreshAppearanceCard();
        if (!setupDone) openWizard('first');
        renderDashboard();
    } catch (err) {
        console.error(err);
        showStartupError('⚠️ The app could not start.<br>Please restart it. Your saved data is not affected.');
        toast('Database error. Please restart the app.', 'error');
    }
}

document.addEventListener('DOMContentLoaded', startApp);

