/* ===== features/app-lock.js ===== */
/**
 * Optional 4-digit PIN lock.
 */

/* ═══ APP LOCK — 4-digit PIN, PBKDF2-SHA256 hashed with a random salt. Stored on this device only,
   never included in backups. Forgotten PIN → erase data and restore from a backup file. ═══ */
var LK = {
    cfg: null, mode: 'unlock', buf: '', first: '', fails: 0, until: 0, hiddenAt: 0
};

LK.buf = '';

function lkHex(u) {
    return Array.from(new Uint8Array(u)).map(function (b) {
        return b.toString(16).padStart(2, '0');
    }).join('');
}

async function lkHash(pin, saltHex) {
    var salt = new Uint8Array(saltHex.match(/../g).map(function (h) {
        return parseInt(h, 16);
    }));
    var k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    return lkHex(await crypto.subtle.deriveBits({
        name: 'PBKDF2', salt: salt, iterations: 150000, hash: 'SHA-256'
    }, k, 256));
}

function lkBuildPad() {
    var p = document.getElementById('lockPad');
    if (p.children.length)
        return;
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
    keys.forEach(function (k) {
        var b = document.createElement('button');
        b.textContent = k;
        if (!k) {
            b.style.visibility = 'hidden';
        }
        b.onclick = function () {
            lkKey(k);
        };
        p.appendChild(b);
    });
}

function lkDots() {
    var d = document.querySelectorAll('#lockDots i');
    d.forEach(function (e, i) {
        e.className = i < LK.buf.length ? 'on' : '';
    });
}

function lkShow(mode, title, msg) {
    LK.mode = mode;
    LK.buf = '';
    lkBuildPad();
    lkDots();
    document.getElementById('lockTitle').textContent = title;
    document.getElementById('lockMsg').textContent = msg || '';
    document.getElementById('lockScreen').classList.add('show');
    document.getElementById('lockCancel').style.display = (mode === 'unlock') ? 'none' : '';
    document.getElementById('lockForgot').style.display = (mode === 'unlock') ? '' : 'none';
}

function lkHide() {
    document.getElementById('lockScreen').classList.remove('show');
    LK.buf = '';
}

async function lkKey(k) {
    if (k === '⌫') {
        LK.buf = LK.buf.slice(0, -1);
        lkDots();
        return;
    }
    if (!k || LK.buf.length >= 4)
        return;
    if (Date.now() < LK.until) {
        document.getElementById('lockMsg').textContent = 'Too many attempts. Wait ' + Math.ceil((LK.until - Date.now()) / 1000) + 's';
        return;
    }
    LK.buf += k;
    lkDots();
    if (LK.buf.length < 4)
        return;
    var pin = LK.buf;
    if (LK.mode === 'unlock') {
        var ok = LK.cfg && (await lkHash(pin, LK.cfg.salt)) === LK.cfg.hash;
        if (ok) {
            LK.fails = 0;
            LK.until = 0;
            if (LK.cfg && (LK.cfg.fails || LK.cfg.until)) {
                LK.cfg.fails = 0;
                LK.cfg.until = 0;
                await dbPut('settings', { id: 'appLock', value: LK.cfg });
            }
            lkHide();
            return;
        }
        LK.fails++;
        LK.buf = '';
        lkDots();
        if (LK.fails >= 5) {
            LK.until = Date.now() + 30000 * Math.min(LK.fails - 4, 10);
            document.getElementById('lockMsg').textContent = 'Too many attempts. Try again in ' + Math.ceil((LK.until - Date.now()) / 1000) + 's';
        } else
            document.getElementById('lockMsg').textContent = 'Wrong PIN (' + (5 - LK.fails) + ' tries left)';
        if (LK.cfg) {
            LK.cfg.fails = LK.fails;
            LK.cfg.until = LK.until;
            await dbPut('settings', { id: 'appLock', value: LK.cfg });
        }
    } else if (LK.mode === 'verifyOld') {
        var ok2 = (await lkHash(pin, LK.cfg.salt)) === LK.cfg.hash;
        if (ok2)
            lkShow('set1', 'Enter new PIN', '');
        else {
            LK.buf = '';
            lkDots();
            document.getElementById('lockMsg').textContent = 'Wrong PIN';
        }
    } else if (LK.mode === 'set1') {
        LK.first = pin;
        lkShow('set2', 'Confirm new PIN', '');
    } else if (LK.mode === 'set2') {
        if (pin !== LK.first) {
            lkShow('set1', 'Enter new PIN', 'PINs did not match — try again');
            return;
        }
        var saltB = new Uint8Array(16);
        crypto.getRandomValues(saltB);
        var salt = lkHex(saltB);
        LK.cfg = {
            salt: salt, hash: await lkHash(pin, salt)
        };
        await dbPut('settings', {
            id: 'appLock', value: LK.cfg
        });
        await auditLog('APP_LOCK', 'PIN set');
        lkHide();
        toast('PIN saved', 'success');
        lkRefreshCard();
    }
}

async function lockInit() {
    try {
        LK.cfg = await getSetting('appLock', null);
        if (LK.cfg) {
            LK.fails = LK.cfg.fails || 0;
            LK.until = LK.cfg.until || 0;
        }
    } catch (e) {
        LK.cfg = null;
    }
    lkRefreshCard();
    if (LK.cfg)
        lkShow('unlock', 'Enter PIN', '');
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            LK.hiddenAt = Date.now();
        } else if (LK.cfg && LK.hiddenAt && Date.now() - LK.hiddenAt > 30000 && !document.getElementById('lockScreen').classList.contains('show')) {
            lkShow('unlock', 'Enter PIN', '');
        }
    });
}

function lkRefreshCard() {
    var st = document.getElementById('lockStatus');
    if (!st)
        return;
    st.textContent = LK.cfg ? 'PIN lock is ON. The app asks for the PIN on opening and after 30 seconds in the background.' : 'No PIN set. Anyone who opens this phone can see children\u2019s details.';
    document.getElementById('lockSetBtn').textContent = LK.cfg ? 'Change PIN' : 'Set PIN';
    document.getElementById('lockRemoveBtn').style.display = LK.cfg ? '' : 'none';
}

function lockStartSetup() {
    if (!(window.crypto && crypto.subtle)) {
        toast('PIN lock is not available on this device', 'error');
        return;
    }
    LK.cfg ? lkShow('verifyOld', 'Enter current PIN', '') : lkShow('set1', 'Choose a 4-digit PIN', '');
}

function lockCancelSetup() {
    lkHide();
}

async function lockRemove() {
    if (!(await askConfirm('Remove the PIN lock?')))
        return;
    LK.mode = 'verifyRemove';
    var pin = prompt('Enter current PIN to remove the lock');
    if (pin === null)
        return;
    if (LK.cfg && (await lkHash(pin.trim(), LK.cfg.salt)) === LK.cfg.hash) {
        await dbDelete('settings', 'appLock');
        LK.cfg = null;
        await auditLog('APP_LOCK', 'PIN removed');
        lkRefreshCard();
        toast('PIN removed', 'success');
    } else
        toast('Wrong PIN', 'error');
}

async function lockForgot() {
    if (!(await askConfirm('Forgot PIN?\n\nThe only way in is to ERASE all data on this phone and then restore from a backup file. Continue?')))
        return;
    if (!(await askConfirm('This permanently deletes ALL children, assignments and attendance on this phone. Are you sure?')))
        return;
    var empty = {};
    STORES.forEach(function (s) { empty[s] = []; });
    await dbReplaceAll(empty);
    try {
        Object.keys(localStorage).forEach(function (k) {
            if (k.indexOf('attDraft_v1_') === 0)
                localStorage.removeItem(k);
        });
    } catch (_) {}
    LK.cfg = null;
    LK.fails = 0;
    LK.until = 0;
    lkHide();
    toast('Data erased. Use Data → Restore Backup.', 'warning');
    location.reload();
}

