/* ===== features/parish-photo.js ===== */
/**
 * PARISH PHOTO for the Home screen. Chosen from the phone, scaled down, kept only on the phone (settings store).
 */

const PHOTO_MAX_SIDE = 900;

function loadImage(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file), img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file is not a picture')); };
        img.src = url;
    });
}

/** Scale to at most PHOTO_MAX_SIDE on the long side and compress, so the stored photo stays small. */
async function scaledPhotoDataUrl(file) {
    const img = await loadImage(file);
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.78);
}

async function chooseParishPhoto(event) {
    const file = event.target.files[0];
    if (!file) return;
    try {
        await setSetting('parishPhoto', await scaledPhotoDataUrl(file));
        toast('Photo saved. See it on Home.', 'success');
    } catch (e) {
        toast(e.message, 'error');
    }
}

async function removeParishPhoto() {
    await setSetting('parishPhoto', '');
    toast('Photo removed', 'info');
}

