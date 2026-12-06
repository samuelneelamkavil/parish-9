/* ===== features/children-filters.js ===== */
/**
 * Modular Children Directory Filter & Sort Engine:
 *   - Streamlined Status Pills: Active | Inactive | All
 *   - 1-Tap Header Sort Cycle: Name -> Age -> Height -> Attendance -> Seniority
 *   - Collapsible Filter Drawer: Unit, Class, Priest Time (joinedUnder), Height
 */

const CHILD_SORT_CYCLE = [
    { key: 'name', label: 'Name' },
    { key: 'age', label: 'Age' },
    { key: 'height', label: 'Height' },
    { key: 'attendance', label: 'Attendance' },
    { key: 'seniority', label: 'Seniority' }
];
let childStatusMode = 'active';
let childSortMode = 'name';

function toggleChildFilters() {
    const dr = document.getElementById('childFilterDrawer');
    const btn = document.getElementById('childFilterToggleBtn');
    if (!dr || !btn) return;
    const isOpen = dr.classList.toggle('open');
    btn.classList.toggle('open', isOpen);
    btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

function setChildStatusChip(statusVal) {
    childStatusMode = statusVal || 'active';
    renderChildrenTable();
}

function cycleChildSort() {
    const idx = CHILD_SORT_CYCLE.findIndex(x => x.key === childSortMode);
    childSortMode = CHILD_SORT_CYCLE[(idx + 1) % CHILD_SORT_CYCLE.length].key;
    renderChildrenTable();
}

function resetChildFilters() {
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setVal('childSearch', '');
    setVal('childUnitFilter', 'all');
    setVal('childClassFilter', 'all');
    setVal('childPriestFilter', 'all');
    setVal('childHeightFilter', 'all');
    childStatusMode = 'active';
    childSortMode = 'name';
    renderChildrenTable();
}

function matchesHeightFilter(heightCm, filterVal) {
    if (!filterVal || filterVal === 'all') return true;
    const h = parseFloat(heightCm);
    if (!isFinite(h) || h <= 0) return filterVal === 'unknown';
    if (filterVal === 'xs') return h < 135;
    if (filterVal === 's') return h >= 135 && h < 150;
    if (filterVal === 'm') return h >= 150 && h < 165;
    if (filterVal === 'l') return h >= 165;
    return true;
}

function populateChildFilterDropdowns(children) {
    fillFilterOptions('childUnitFilter', [...new Set(children.map(c => c.unit).filter(Boolean))].sort(), 'All units');
    fillFilterOptions('childClassFilter', [...new Set(children.map(c => c.class).filter(Boolean))].sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0)), 'All classes');
    fillFilterOptions('childPriestFilter', [...new Set(children.map(c => c.joinedUnder).filter(Boolean))].sort(), 'All priest times');
}

function readChildFilterState() {
    const val = (id, fb) => { const el = document.getElementById(id); return el ? el.value : fb; };
    return {
        q: val('childSearch', '').toLowerCase().trim(),
        status: childStatusMode,
        unit: val('childUnitFilter', 'all'),
        klass: val('childClassFilter', 'all'),
        priest: val('childPriestFilter', 'all'),
        height: val('childHeightFilter', 'all'),
        sort: childSortMode
    };
}

function applyChildrenFilters(children, stats, st) {
    const list = children.filter(c =>
        (st.status === 'all' || (st.status === 'inactive' ? c.status !== 'active' : c.status === st.status)) &&
        (st.unit === 'all' || c.unit === st.unit) &&
        (st.klass === 'all' || c.class === st.klass) &&
        (st.priest === 'all' || c.joinedUnder === st.priest) &&
        matchesHeightFilter(c.heightCm, st.height) &&
        (!st.q || [c.name, c.serverId, c.fatherName, c.motherName, c.phone1, c.phone2, c.school, c.unit, c.class, c.joinedUnder].join(' ').toLowerCase().includes(st.q))
    );
    list.sort((a, b) => {
        if (st.sort === 'height') return (b.heightCm || 0) - (a.heightCm || 0);
        const va = childSortValue(a, st.sort, stats), vb = childSortValue(b, st.sort, stats);
        return va < vb ? -1 : va > vb ? 1 : 0;
    });
    return list;
}

function syncChildrenFilterUI(allChildren, filteredList, st) {
    const listArr = Array.isArray(filteredList) ? filteredList : [];
    const filteredCount = Array.isArray(filteredList) ? listArr.length : (filteredList || 0);
    const pill = document.getElementById('childActivePill');
    if (pill) {
        const lbl = st.status === 'active' ? 'Active' : (st.status === 'inactive' ? 'Inactive' : 'Total');
        pill.textContent = filteredCount + ' ' + lbl;
    }

    const szEl = document.getElementById('childSizeSummary');
    if (szEl) {
        const counts = { XS: 0, S: 0, M: 0, L: 0 };
        listArr.forEach(c => {
            const s = typeof sizeFromHeight === 'function' ? sizeFromHeight(c.heightCm) : '';
            if (counts[s] !== undefined) counts[s]++;
        });
        const totalSized = counts.XS + counts.S + counts.M + counts.L;
        szEl.textContent = totalSized
            ? ('Uniforms · XS:' + counts.XS + ' · S:' + counts.S + ' · M:' + counts.M + ' · L:' + counts.L)
            : 'No height data yet';
    }

    document.querySelectorAll('#childStatusChips button').forEach(b => {
        b.classList.toggle('on', b.dataset.st === st.status);
    });

    const sortBtn = document.getElementById('childSortBtn');
    const sortObj = CHILD_SORT_CYCLE.find(x => x.key === st.sort) || CHILD_SORT_CYCLE[0];
    if (sortBtn) {
        sortBtn.textContent = '⇅ ' + sortObj.label;
        sortBtn.classList.toggle('active', st.sort !== 'name');
    }

    let activeFilters = 0;
    if (st.unit !== 'all') activeFilters++;
    if (st.klass !== 'all') activeFilters++;
    if (st.priest !== 'all') activeFilters++;
    if (st.height !== 'all') activeFilters++;

    const badge = document.getElementById('childFilterBadge');
    const btn = document.getElementById('childFilterToggleBtn');
    if (badge) { badge.style.display = activeFilters ? 'inline-flex' : 'none'; badge.textContent = String(activeFilters); }
    if (btn) btn.classList.toggle('has-active', activeFilters > 0);
}
