/* ===== core/shell.js ===== */
/**
 * Application shell: toasts, modal dialogs and screen navigation.
 */

function toast(msg, type = 'info') {
    const c = document.getElementById('toastContainer');
    const icons = {
        success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️'
    };
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.innerHTML = '<span style="font-size:var(--fs-4);flex-shrink:0">' + icons[type] + '</span><span>' + msg + '</span>';
    c.appendChild(t);
    setTimeout(() => {
        t.style.opacity = '0';
        t.style.transform = 'translateY(-12px)';
        setTimeout(() => t.remove(), 300);
    }, 3200);
}

let currentView = 'dashboard', unsavedChanges = false;

function goLeave() {
    navTo('leave');
}

/** What each screen does when it is opened. */
const VIEW_ENTER = {
    dashboard: () => renderDashboard(),
    children: () => renderChildrenTable(),
    assignment: () => initAssignment(),
    attendance: () => initMassAttendance(),
    events: () => renderEvents(),
    reports: () => initReports(),
    leave: () => lvInit(),
    settings: () => {
        lrFillSettingsForm();
        if (typeof renderAppearanceCard === 'function') renderAppearanceCard();
        if (typeof parishCardRefresh === 'function') parishCardRefresh();
        if (typeof lkRefreshCard === 'function') lkRefreshCard();
        const priv = document.getElementById('privacySecurityInfo');
        if (priv) {
            const eng = (typeof getStorageEngineName === 'function') ? getStorageEngineName() : 'IndexedDB (Local)';
            priv.innerHTML = 'Storage: <b>' + esc(eng) + '</b> · Offline-only (zero trackers, zero cloud uploads). All exports are user-initiated.';
        }
    },
    data: () => {
        const now = new Date();
        populateMonthSel('expMonth', now.getMonth() + 1);
        populateYearSel('expYear', now.getFullYear());
        populateMonthSel('blogMonth', now.getMonth() + 1);
        populateYearSel('blogYear', now.getFullYear());
        const tab = (typeof pendingDataTab === 'string' && pendingDataTab) ? pendingDataTab : 'import';
        if (typeof pendingDataTab !== 'undefined') pendingDataTab = '';
        switchDataTab(tab);
    }
};

function navTo(view) {
    if (unsavedChanges) {
        askConfirm('You have unsaved changes. Leave this screen without saving?', { okLabel: 'Leave', danger: false }).then(ok => { if (ok) { unsavedChanges = false; navTo(view); } });
        return;
    }
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const el = document.getElementById('view-' + view);
    if (el) el.classList.add('active');
    const nav = document.querySelector('.nav-item[data-view="' + view + '"]');
    if (nav) nav.classList.add('active');
    currentView = view;
    window.scrollTo(0, 0);
    if (VIEW_ENTER[view]) VIEW_ENTER[view]();
}

let modalReturnFocus = null;

/** Icon-only buttons get a spoken name from their tooltip (screen readers). */
function ensureButtonLabels(root) {
    (root || document).querySelectorAll('button:not([aria-label])').forEach(b => {
        const text = (b.textContent || '').trim();
        if ((!text || text.length <= 2) && b.getAttribute('title')) b.setAttribute('aria-label', b.getAttribute('title'));
    });
}

function openModal(title, bodyHTML, footerHTML = '') {
    const overlay = document.getElementById('modalOverlay');
    if (!overlay.classList.contains('active')) modalReturnFocus = document.activeElement;
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHTML;
    document.getElementById('modalFooter').innerHTML = footerHTML;
    overlay.classList.add('active');
    ensureButtonLabels(overlay);
    const close = overlay.querySelector('.modal-close');
    if (close) try { close.focus(); } catch (e) { /* not focusable */ }
}

function closeModal() {
    document.getElementById('modalOverlay').classList.remove('active');
    if (modalReturnFocus && modalReturnFocus.focus && document.contains(modalReturnFocus)) try { modalReturnFocus.focus(); } catch (e) { /* gone */ }
    modalReturnFocus = null;
}

/** Escape closes the open window; Tab stays inside it. */
document.addEventListener('keydown', e => {
    const overlay = document.getElementById('modalOverlay');
    if (!overlay || !overlay.classList.contains('active') || document.querySelector('.cdlg-overlay')) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
    if (e.key !== 'Tab') return;
    const items = Array.from(overlay.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(x => !x.disabled && x.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

/**
 * The app's own confirmation box, used instead of the phone browser's plain box. Returns a Promise: true = confirmed.
 * Focus starts on Cancel, Escape or a tap outside cancels, Tab stays inside, and focus returns afterwards.
 */
function askConfirm(message, opts) {
    opts = opts || {};
    return new Promise(resolve => {
        const text = String(message);
        const danger = opts.danger !== undefined ? opts.danger : /delete|erase|replace|remove|permanent|clear/i.test(text);
        const previous = document.activeElement;
        const id = 'cdlg' + Date.now();
        const overlay = document.createElement('div');
        overlay.className = 'cdlg-overlay';
        overlay.innerHTML = '<div class="cdlg" role="alertdialog" aria-modal="true" aria-labelledby="' + id + 't" aria-describedby="' + id + 'm">' +
            '<div class="cdlg-title" id="' + id + 't"></div><div class="cdlg-msg" id="' + id + 'm"></div>' +
            '<div class="cdlg-actions"><button type="button" class="btn btn-secondary" data-r="0"></button>' +
            '<button type="button" class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" data-r="1"></button></div></div>';
        overlay.querySelector('.cdlg-title').textContent = opts.title || (danger ? 'Please confirm' : 'Confirm');
        overlay.querySelector('.cdlg-msg').textContent = text;
        overlay.querySelector('[data-r="0"]').textContent = opts.cancelLabel || 'Cancel';
        overlay.querySelector('[data-r="1"]').textContent = opts.okLabel || (danger ? 'Yes, continue' : 'Continue');
        const done = value => {
            document.removeEventListener('keydown', onKey, true);
            overlay.remove();
            if (previous && previous.focus && document.contains(previous)) try { previous.focus(); } catch (e) { /* gone */ }
            resolve(value);
        };
        const onKey = e => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
            else if (e.key === 'Tab') {
                const b = overlay.querySelectorAll('button'), first = b[0], last = b[b.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            }
        };
        overlay.addEventListener('click', e => { if (e.target === overlay) done(false); });
        overlay.querySelectorAll('button').forEach(b => b.addEventListener('click', () => done(b.dataset.r === '1')));
        document.addEventListener('keydown', onKey, true);
        document.body.appendChild(overlay);
        overlay.querySelector('[data-r="0"]').focus();
    });
}

function closeModalBackdrop(e) {
    if (e.target === document.getElementById('modalOverlay'))
        closeModal();
}

window.addEventListener('beforeunload', e => {
    if (unsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
    }
});

