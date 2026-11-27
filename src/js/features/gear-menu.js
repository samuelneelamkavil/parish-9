/* ===== features/gear-menu.js ===== */
/**
 * GEAR MENU (top right): strictly segregated, zero overlap.
 * Exact order: Duties, Duty Roster, Leave, Message, Data, Activity Log, Settings.
 */

let pendingDataTab = '';

function openDataTab(tab) {
    closeModal();
    if (tab === 'leave') {
        navTo('leave');
        return;
    }
    if (tab === 'settings') {
        navTo('settings');
        return;
    }
    pendingDataTab = tab || 'import';
    navTo('data');
}

const GEAR_ITEMS = [
    { icon: 'church', label: 'Duties', hint: 'Assign servers to each Mass', action: "closeModal();navTo('assignment')" },
    { icon: 'file', label: 'Duty Roster', hint: 'Printable Weekly & Monthly rosters', action: 'closeModal();openDutyRoster()' },
    { icon: 'leave', label: 'Leave', hint: 'Mark or update server leave', action: "closeModal();navTo('leave')" },
    { icon: 'message', label: 'Message', hint: 'WhatsApp templates (Malayalam / English)', action: 'closeModal();openTemplateEditor()' },
    { icon: 'database', label: 'Data', hint: 'Import, Export, Blog & Backup', action: "closeModal();navTo('data')" },
    { icon: 'refresh', label: 'Activity Log', hint: 'Recent changes made on this device', action: 'closeModal();openActivityLog()' },
    { icon: 'gear', label: 'Settings', hint: 'Appearance, parish setup, photo & PIN', action: "closeModal();navTo('settings')" }
];

/** The latest changes made in the app (kept on this phone). */
async function openActivityLog() {
    const logs = (await dbGetAll('audit')).sort((a, b) => b.ts - a.ts).slice(0, 60);
    openModal('Activity Log', logs.length
        ? logs.map(l => '<div class="actr"><span>' + esc(l.detail) + '</span><span class="text-muted act-date">' + new Date(l.ts).toLocaleString() + '</span></div>').join('')
        : '<div class="text-muted">Nothing recorded yet.</div>');
}

function openGearMenu() {
    openModal('Menu', GEAR_ITEMS.map(i =>
        '<button class="gear-item" onclick="' + i.action + '"><span class="gear-ic"><svg class="ic" viewBox="0 0 24 24"><use href="#i-' + i.icon + '"/></svg></span>' +
        '<span><b>' + i.label + '</b><small>' + i.hint + '</small></span></button>').join(''));
}
