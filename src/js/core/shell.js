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
    if (unsavedChanges && !confirm('Unsaved changes. Leave?'))
        return;
    unsavedChanges = false;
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

function openModal(title, bodyHTML, footerHTML = '') {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHTML;
    document.getElementById('modalFooter').innerHTML = footerHTML;
    document.getElementById('modalOverlay').classList.add('active');
}

function closeModal() {
    document.getElementById('modalOverlay').classList.remove('active');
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

