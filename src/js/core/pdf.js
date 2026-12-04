/* ===== core/pdf.js ===== */
/**
 * PDF WRITER (no dependencies)
 * ---------------------------------------------------------------------------
 * Builds simple, print-ready PDF files: text (Helvetica / Helvetica Bold), rectangles and lines.
 * Latin characters only (the standard PDF fonts); other characters print as "?".
 *
 *   const doc = new PdfDocument(595, 842);          // A4 portrait, points
 *   const page = doc.addPage();
 *   page.rect(40, 40, 200, 30, { fill: pdfColor('#1a4fbd') });
 *   page.text(50, 60, 'Year Plan', { size: 16, bold: true, color: [1, 1, 1] });
 *   const blob = doc.toBlob();
 *
 * All y values are measured from the TOP of the page. `text` y is the baseline.
 */

/* Character widths (1/1000 em) of Helvetica and Helvetica-Bold for characters 32 to 126. */
var PDF_WIDTHS_REGULAR = [].concat([278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278], [556, 556, 556, 556, 556, 556, 556, 556, 556, 556], [278, 278, 584, 584, 584, 556, 1015], [667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611], [278, 278, 278, 469, 556, 333], [556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500], [334, 260, 334, 584]);

var PDF_WIDTHS_BOLD = [].concat([278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278], [556, 556, 556, 556, 556, 556, 556, 556, 556, 556], [333, 333, 584, 584, 584, 611, 975], [722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611], [333, 278, 333, 584, 556, 333], [556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500], [389, 280, 389, 584]);

const PDF_INK = [0.13, 0.16, 0.22];

/** '#rrggbb' -> [r, g, b] in 0..1 */
function pdfColor(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255];
}

function pdfNum(n) {
    return String(Math.round(n * 100) / 100);
}

function pdfColorOp(c, op) {
    return pdfNum(c[0]) + ' ' + pdfNum(c[1]) + ' ' + pdfNum(c[2]) + ' ' + op;
}

function pdfCharWidth(code, bold) {
    const table = bold ? PDF_WIDTHS_BOLD : PDF_WIDTHS_REGULAR;
    if (code >= 32 && code <= 126) return table[code - 32];
    if (code === 0x2014) return 1000;
    if (code === 0x2013) return 556;
    if (code === 0x2022) return 350;
    if (code === 0xB7) return 278;
    return 556;
}

/** Text as an escaped PDF string body (WinAnsi). */
function pdfEncode(text) {
    let out = '';
    for (const ch of String(text)) {
        const c = ch.charCodeAt(0);
        let b = c < 256 ? c : 63;
        if (c === 0x2014) b = 0x97; else if (c === 0x2013) b = 0x96; else if (c === 0x2022) b = 0x95;
        else if (c === 0x2019 || c === 0x2018) b = 39; else if (c === 0x201C || c === 0x201D) b = 34;
        if (b === 40 || b === 41 || b === 92) out += '\\' + String.fromCharCode(b);
        else out += b < 32 ? ' ' : String.fromCharCode(b);
    }
    return out;
}

class PdfPage {
    constructor(doc) {
        this.doc = doc;
        this.content = '';
    }

    text(x, baseline, str, opt) {
        const o = Object.assign({ size: 10, bold: false, color: PDF_INK, align: 'left' }, opt);
        const width = this.doc.measure(str, o.size, o.bold);
        if (o.align === 'center') x -= width / 2; else if (o.align === 'right') x -= width;
        this.content += 'BT ' + (o.bold ? '/F2 ' : '/F1 ') + pdfNum(o.size) + ' Tf ' + pdfColorOp(o.color, 'rg') + ' ' + pdfNum(x) + ' ' + pdfNum(this.doc.height - baseline) + ' Td (' + pdfEncode(str) + ') Tj ET\n';
    }

    rect(x, top, w, h, opt) {
        const o = Object.assign({ fill: null, stroke: null, lineWidth: 0.5 }, opt), y = this.doc.height - top - h;
        if (o.fill) this.content += pdfColorOp(o.fill, 'rg') + '\n' + pdfNum(x) + ' ' + pdfNum(y) + ' ' + pdfNum(w) + ' ' + pdfNum(h) + ' re f\n';
        if (o.stroke) this.content += pdfColorOp(o.stroke, 'RG') + '\n' + pdfNum(o.lineWidth) + ' w ' + pdfNum(x) + ' ' + pdfNum(y) + ' ' + pdfNum(w) + ' ' + pdfNum(h) + ' re S\n';
    }

    line(x1, top1, x2, top2, opt) {
        const o = Object.assign({ color: PDF_INK, lineWidth: 0.5 }, opt);
        this.content += pdfColorOp(o.color, 'RG') + '\n' + pdfNum(o.lineWidth) + ' w ' + pdfNum(x1) + ' ' + pdfNum(this.doc.height - top1) + ' m ' + pdfNum(x2) + ' ' + pdfNum(this.doc.height - top2) + ' l S\n';
    }
}

class PdfDocument {
    constructor(width, height) {
        this.width = width || 595;
        this.height = height || 842;
        this.pages = [];
    }

    addPage() {
        const page = new PdfPage(this);
        this.pages.push(page);
        return page;
    }

    measure(str, size, bold) {
        let w = 0;
        for (const ch of String(str)) w += pdfCharWidth(ch.charCodeAt(0), bold);
        return w * size / 1000;
    }

    /** Word-wrap to a width. Over-long single words are split. Always returns at least one line. */
    wrap(str, maxWidth, size, bold) {
        const words = String(str || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
        if (!words.length) return [''];
        const lines = [];
        let current = '';
        for (let word of words) {
            while (this.measure(word, size, bold) > maxWidth && word.length > 1) {
                let cut = word.length - 1;
                while (cut > 1 && this.measure(word.slice(0, cut), size, bold) > maxWidth) cut--;
                if (current) { lines.push(current); current = ''; }
                lines.push(word.slice(0, cut));
                word = word.slice(cut);
            }
            const test = current ? current + ' ' + word : word;
            if (current && this.measure(test, size, bold) > maxWidth) { lines.push(current); current = word; } else current = test;
        }
        if (current) lines.push(current);
        return lines;
    }

    toBytes() {
        const n = this.pages.length, objs = [];
        objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
        objs[2] = '<< /Type /Pages /Kids [' + this.pages.map((p, i) => (5 + 2 * i) + ' 0 R').join(' ') + '] /Count ' + n + ' >>';
        objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
        objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
        this.pages.forEach((p, i) => {
            if (!p._branded) {
                p.text('Altar Boys  |  by SAMURAI', this.width - 18, this.height - 9, { size: 7, color: [0.55, 0.58, 0.64], align: 'right' });
                p._branded = true;
            }
            objs[5 + 2 * i] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + this.width + ' ' + this.height + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + 2 * i) + ' 0 R >>';
            objs[6 + 2 * i] = '<< /Length ' + p.content.length + ' >>\nstream\n' + p.content + 'endstream';
        });
        const count = objs.length - 1, offsets = [];
        let out = '%PDF-1.4\n';
        for (let i = 1; i <= count; i++) { offsets[i] = out.length; out += i + ' 0 obj\n' + objs[i] + '\nendobj\n'; }
        const xref = out.length;
        out += 'xref\n0 ' + (count + 1) + '\n0000000000 65535 f \n';
        for (let i = 1; i <= count; i++) out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
        out += 'trailer\n<< /Size ' + (count + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
        const bytes = new Uint8Array(out.length);
        for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
        return bytes;
    }

    toBlob() {
        return new Blob([this.toBytes()], { type: 'application/pdf' });
    }
}

