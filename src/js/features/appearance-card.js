/* ===== features/appearance-card.js ===== */
/**
 * Data tab > Appearance card: segmented controls for theme and text size.
 * (Moves to the Settings screen in the navigation redesign.)
 */

function segmentedHTML(group, options, current) {
    return '<div class="segmented" role="radiogroup" aria-label="' + group + '">' + options.map(function (o) {
        return '<button type="button" role="radio" aria-checked="' + (o[0] === current) + '" class="' + (o[0] === current ? 'on' : '') +
            '" onclick="setAppearance({' + group + ':\'' + o[0] + '\'})">' + o[1] + '</button>';
    }).join('') + '</div>';
}

function refreshAppearanceCard() {
    var host = document.getElementById('appearanceControls');
    if (!host) return;
    host.innerHTML =
        '<div class="field-label">Theme</div>' + segmentedHTML('theme', THEME_OPTIONS, APPEARANCE.theme) +
        '<div class="field-label">Text size</div>' + segmentedHTML('text', TEXT_OPTIONS, APPEARANCE.text);
}

