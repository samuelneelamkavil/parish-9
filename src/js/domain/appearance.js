/* ===== domain/appearance.js ===== */
/**
 * APPEARANCE: theme (auto / light / dark) and text size (normal / large / xlarge).
 * Stored in the settings store under 'appearance'; mirrored to localStorage (key 'appearanceCache') so
 * js/early-theme.js can paint the right colours before the database is open.
 */

var APPEARANCE = { theme: 'light', text: 'normal' };
var THEME_OPTIONS = [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']];
var TEXT_OPTIONS = [['light', 'Light'], ['normal', 'Normal'], ['large', 'Large']];

function systemPrefersDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function resolveTheme(pref) {
    return pref === 'dark' || (pref === 'auto' && systemPrefersDark()) ? 'dark' : 'light';
}

/** Merge values into the cache used by early-theme.js. */
function cacheAppearance(patch) {
    try {
        var cache = JSON.parse(localStorage.getItem('appearanceCache') || '{}');
        Object.keys(patch).forEach(function (k) { cache[k] = patch[k]; });
        localStorage.setItem('appearanceCache', JSON.stringify(cache));
    } catch (e) { /* storage unavailable: nothing to cache */ }
}

/** Keep the browser / status-bar colour in step with the page background. */
function syncThemeColorMeta() {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--ivory').trim() || '#f0f4ff');
}

function applyAppearance() {
    var root = document.documentElement;
    root.setAttribute('data-theme', resolveTheme(APPEARANCE.theme));
    root.setAttribute('data-text', APPEARANCE.text);
    cacheAppearance({ theme: APPEARANCE.theme, text: APPEARANCE.text });
    syncThemeColorMeta();
}

async function loadAppearance() {
    var saved = await getSetting('appearance', null);
    if (saved) {
        APPEARANCE = Object.assign({ theme: 'light', text: 'normal' }, saved);
        if (APPEARANCE.text === 'xlarge') APPEARANCE.text = 'large';
    }
    applyAppearance();
    if (window.matchMedia) {          /* "Auto" follows the phone live */
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var onChange = function () { if (APPEARANCE.theme === 'auto') applyAppearance(); };
        if (mq.addEventListener) mq.addEventListener('change', onChange);
    }
}

async function setAppearance(patch) {
    APPEARANCE = Object.assign({}, APPEARANCE, patch);
    applyAppearance();
    await setSetting('appearance', APPEARANCE);
    refreshAppearanceCard();
}

