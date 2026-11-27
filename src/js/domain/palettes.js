/* ===== domain/palettes.js ===== */
/**
 * COLOUR PALETTES
 * ---------------------------------------------------------------------------
 * A palette is three hues (primary / secondary / accent) plus optional saturation factors.
 * From them this module generates every brand colour of the app for BOTH themes:
 *
 *   light theme : each Royal-Blue shade is re-hued and its LUMINANCE is kept, so text that was readable
 *                 on the original shade stays readable on the new one.
 *   dark theme  : colours are rebuilt by role (page, fill, ink, tint ...) with fixed lightness, giving
 *                 layered dark surfaces and softened, readable accents.
 *
 * Status colours (present / absent / late) and neutrals are NOT part of a palette: see css/tokens.css.
 * Public API: PALETTES, PAL_ID, paletteTokens(id, theme), paletteCSS(id), paletteRootCSS(), applyPalette(id)
 */

var PALETTES = [
    { id: 'sanctuary',  name: 'Cathedral Navy',    note: 'Dignified navy & warm gold', p: 218, s: 38,  t: 215, ps: .58, ss: .65, ts: .55 },
    { id: 'burgundy',   name: 'Liturgical Red',    note: 'Traditional burgundy & gold', p: 348, s: 40,  t: 22,  ps: .65, ss: .72, ts: .65 },
    { id: 'emerald',    name: 'Sacred Emerald',    note: 'Calm forest green & sand',   p: 162, s: 38,  t: 192, ps: .64, ss: .68, ts: .62 },
    { id: 'slate',      name: 'Slate & Teal',      note: 'Modern, minimal & crisp',    p: 215, s: 178, t: 212, ps: .24, ss: .62, ts: .35 },
    { id: 'graphite',   name: 'Graphite & Gold',   note: 'Executive monochrome',       p: 220, s: 40,  t: 220, ps: .12, ss: .72, ts: .18 }
];

var PAL_ID = 'sanctuary';

/* Token table: [css variable, Royal-Blue light value, colour family, dark-theme role].
   Families: P primary, S secondary, T accent.  Roles drive the dark lightness (see DARK_LIGHTNESS). */
var PALETTE_TOKENS = [
    ['--ivory',           '#f0f4ff', 'P', 'page'],
    ['--parchment',       '#e4eaf8', 'P', 'page2'],
    ['--row-alt',         '#f8faff', 'P', 'zebra'],
    ['--gold-night',      '#0f1c5e', 'P', 'night'],
    ['--gold-deep',       '#1e3a8a', 'P', 'deep'],
    ['--gold',            '#1a4fbd', 'P', 'fill-strong'],
    ['--gold-mid',        '#2563eb', 'P', 'fill'],
    ['--gold-bright',     '#3b82f6', 'P', 'fill-bright'],
    ['--gold-soft',       '#bfdbfe', 'P', 'line'],
    ['--gold-pale',       '#dbeafe', 'P', 'tint'],
    ['--gold-wash',       '#eff6ff', 'P', 'wash'],
    ['--ink-p',           '#1a4fbd', 'P', 'ink'],
    ['--crimson',         '#4c1d95', 'S', 'fill-strong'],
    ['--crimson-mid',     '#6d28d9', 'S', 'fill'],
    ['--crimson-bright',  '#7c3aed', 'S', 'fill-bright'],
    ['--crimson-soft',    '#c4b5fd', 'S', 'line'],
    ['--crimson-soft2',   '#a78bfa', 'S', 'ink'],
    ['--crimson-pale',    '#ede9fe', 'S', 'tint'],
    ['--crimson-wash',    '#f5f3ff', 'S', 'wash'],
    ['--crimson-wash2',   '#faf5ff', 'S', 'wash'],
    ['--ink-s',           '#4c1d95', 'S', 'ink'],
    ['--purple',          '#312e81', 'T', 'fill-strong'],
    ['--purple-mid',      '#4338ca', 'T', 'fill'],
    ['--purple-pale',     '#e0e7ff', 'T', 'tint'],
    ['--indigo',          '#6366f1', 'T', 'fill-bright'],
    ['--leave',           '#1e40af', 'T', 'fill-strong'],
    ['--leave-fg',        '#3730a3', 'T', 'ink'],
    ['--ink-t',           '#3730a3', 'T', 'ink'],
    ['--blue',            '#0369a1', 'T', 'fill-strong'],
    ['--blue-mid',        '#0ea5e9', 'T', 'fill'],
    ['--blue-pale',       '#e0f2fe', 'T', 'tint'],
    ['--ink-b',           '#0369a1', 'T', 'ink']
];

/* Hue of each family in the Royal-Blue base design (offsets between shades are preserved). */
var PAL_BASE_HUE = { P: 221, S: 262, T: 236 };

/* Dark theme: lightness and saturation factor per role. */
var DARK_LIGHTNESS = {
    page:           { l: .075, s: .35 },
    page2:          { l: .115, s: .32 },
    zebra:          { l: .105, s: .32 },
    night:          { l: .15,  s: .7 },
    deep:           { l: .26,  s: .7 },
    'fill-strong':  { l: .42,  s: .85 },
    fill:           { l: .52,  s: .85 },
    'fill-bright':  { l: .60,  s: .85 },
    line:           { l: .30,  s: .45 },
    tint:           { l: .20,  s: .5 },
    wash:           { l: .14,  s: .45 },
    ink:            { l: .77,  s: .9 }
};

/* ── Colour maths (hex <-> rgb <-> hsl, relative luminance) ──────────────── */

function h2rgb(hex) {
    hex = hex.replace('#', '');
    return [parseInt(hex.substr(0, 2), 16), parseInt(hex.substr(2, 2), 16), parseInt(hex.substr(4, 2), 16)];
}

function rgb2h(rgb) {
    return '#' + rgb.map(function (v) {
        v = Math.max(0, Math.min(255, Math.round(v)));
        return (v < 16 ? '0' : '') + v.toString(16);
    }).join('');
}

function rgb2hsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    var h = 0, s = 0, l = (mx + mn) / 2;
    if (d) {
        s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
        if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (mx === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
    }
    return [h, s, l];
}

function hsl2rgb(hsl) {
    var h = hsl[0] / 360, s = hsl[1], l = hsl[2];
    if (!s) return [l * 255, l * 255, l * 255];
    function channel(p, q, t) {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    }
    var q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [channel(p, q, h + 1 / 3) * 255, channel(p, q, h) * 255, channel(p, q, h - 1 / 3) * 255];
}

function relativeLuminance(rgb) {
    var a = rgb.map(function (v) {
        v /= 255;
        return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4);
    });
    return .2126 * a[0] + .7152 * a[1] + .0722 * a[2];
}

/* ── Shade generation ────────────────────────────────────────────────────── */

/** Palette hue and saturation factor for a family ('P' | 'S' | 'T'). */
function familyOf(palette, family) {
    var key = family.toLowerCase(), satKey = key + 's';
    return { hue: palette[key], sat: palette[satKey] === undefined ? 1 : palette[satKey] };
}

/** Light theme: re-hue a Royal-Blue shade, keeping its luminance so contrast is preserved. */
function lightShade(hex, family, palette) {
    var rgb0 = h2rgb(hex), hsl = rgb2hsl(rgb0), f = familyOf(palette, family);
    hsl[0] = ((hsl[0] - PAL_BASE_HUE[family] + f.hue) % 360 + 360) % 360;
    hsl[1] = Math.min(1, hsl[1] * f.sat);
    var l0 = rgb2hsl(rgb0)[2];
    if (l0 > .92) hsl[1] = Math.min(hsl[1], .16);        /* page canvases stay clean & neutral */
    else if (l0 > .85) hsl[1] = Math.min(hsl[1], .45);   /* soft tints stay understated */
    var target = relativeLuminance(rgb0), lo = 0, hi = 1;
    for (var i = 0; i < 22; i++) {                                    /* bisect lightness to match luminance */
        var mid = (lo + hi) / 2;
        if (relativeLuminance(hsl2rgb([hsl[0], hsl[1], mid])) < target) lo = mid; else hi = mid;
    }
    return rgb2h(hsl2rgb([hsl[0], hsl[1], (lo + hi) / 2]));
}

/** Dark theme: rebuild a shade from its role. */
function darkShade(hex, family, role, palette) {
    var hsl = rgb2hsl(h2rgb(hex)), f = familyOf(palette, family), spec = DARK_LIGHTNESS[role];
    hsl[0] = ((hsl[0] - PAL_BASE_HUE[family] + f.hue) % 360 + 360) % 360;
    hsl[1] = Math.min(1, Math.max(.12, hsl[1]) * f.sat * spec.s);
    var lightness = spec.l;
    if (role.indexOf('fill') === 0) {            /* fills carry white text: keep contrast with white >= 4.5:1 */
        var maxLuminance = 1.05 / 4.5 - .05;
        while (lightness > .2 && relativeLuminance(hsl2rgb([hsl[0], hsl[1], lightness])) > maxLuminance) lightness -= .01;
    }
    return rgb2h(hsl2rgb([hsl[0], hsl[1], lightness]));
}

/** All brand tokens of a palette for one theme: { '--gold': '#1a4fbd', ... } */
function paletteTokens(id, theme) {
    var palette = PALETTES.filter(function (x) { return x.id === id; })[0] || PALETTES[0];
    var dark = theme === 'dark', tokens = {};
    PALETTE_TOKENS.forEach(function (t) {
        if (dark) tokens[t[0]] = darkShade(t[1], t[2], t[3], palette);
        else tokens[t[0]] = lightShade(t[1], t[2], palette);
    });
    tokens['--p-rgb'] = h2rgb(tokens['--gold-mid']).join(', ');
    tokens['--p2-rgb'] = h2rgb(tokens['--gold']).join(', ');
    tokens['--s-rgb'] = h2rgb(tokens['--crimson-mid']).join(', ');
    tokens['--s2-rgb'] = h2rgb(tokens['--crimson']).join(', ');
    return tokens;
}

function tokensToCSS(selector, tokens) {
    return selector + '{' + Object.keys(tokens).map(function (k) { return k + ':' + tokens[k]; }).join(';') + '}';
}

/** CSS text carrying both themes. */
function paletteCSS(id) {
    return tokensToCSS(':root', paletteTokens(id, 'light')) + '\n' + tokensToCSS(':root[data-theme="dark"]', paletteTokens(id, 'dark'));
}

/** Light-theme variables only: used by exported documents (blog) which are always light. */
function paletteRootCSS() {
    return tokensToCSS(':root', paletteTokens(PAL_ID, 'light'));
}

/** Install a palette in the running app (and cache it so the next start paints correctly at once). */
function applyPalette(id) {
    PAL_ID = id;
    var css = paletteCSS(id), el = document.getElementById('palette-style');
    if (!el) {
        el = document.createElement('style');
        el.id = 'palette-style';
        document.head.appendChild(el);
    }
    el.textContent = css;
    cacheAppearance({ paletteCss: css });
    if (typeof syncThemeColorMeta === 'function') syncThemeColorMeta();
}

