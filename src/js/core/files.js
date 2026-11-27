/* ===== core/files.js ===== */
/**
 * Saving and sharing files: Android share sheet inside the app, normal download in a browser.
 */

/* SAVE / SHARE FILE — Android: write to cache and open the share sheet (Drive, WhatsApp, Files…).
   Browser: ordinary download. Anchor downloads do NOT work inside an Android WebView. */
async function saveBlobFile(blob, filename) {
    const P = window.Capacitor && Capacitor.Plugins, native = window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform();
    if (native && P && P.Filesystem && P.Share) {
        const b64 = await new Promise((ok, no) => {
            const r = new FileReader();
            r.onload = () => ok(String(r.result).split(',')[1]);
            r.onerror = () => no(r.error);
            r.readAsDataURL(blob);
        });
        const w = await P.Filesystem.writeFile({
            path: filename, data: b64, directory: 'CACHE'
        });
        try {
            await P.Share.share({
                title: filename, files: [w.uri], dialogTitle: 'Save or share ' + filename
            });
        } finally {
            // Forensic hygiene: remove temporary plaintext export from CACHE after share sheet closes
            setTimeout(() => {
                if (P.Filesystem && P.Filesystem.deleteFile) {
                    P.Filesystem.deleteFile({ path: filename, directory: 'CACHE' }).catch(() => {});
                }
            }, 4000);
        }
        return;
    }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, 3000);
}

function triggerDownload(content, filename) {
    try {
        // UTF-8 BOM ensures phones and Excel open the CSV correctly
        var BOM = '\uFEFF';
        var blob = new Blob([BOM + content], {
            type: 'text/csv;charset=utf-8;'
        });
        saveBlobFile(blob, filename).catch(function (e) {
            toast('Save failed: ' + e.message, 'error');
        });
    } catch (e) {
        toast('Download failed: ' + e.message, 'error');
    }
}

