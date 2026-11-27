/* ===== features/year-plan-pdf.js ===== */
/**
 * YEAR PLAN as a one-or-more page A4 PDF: months in order, each event with date, title, time and type.
 */

const YEAR_PLAN_TYPE_COLOURS = { feast: '#b45309', meeting: '#1a4fbd', training: '#0f766e', retreat: '#6d28d9', holiday: '#be123c', other: '#475569' };

function buildYearPlanPdf(year, events, parishName, group) {
    const doc = new PdfDocument(595, 842), margin = 42, bottom = 800;
    const list = events.filter(e => e.date && e.date.startsWith(year + '-')).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    const navy = pdfColor('#0f1c5e'), grey = pdfColor('#64748b'), line = pdfColor('#e2e8f0');
    let page, y;

    function newPage(first) {
        page = doc.addPage();
        if (first) {
            page.rect(0, 0, 595, 96, { fill: navy });
            page.text(margin, 44, parishName, { size: 20, bold: true, color: [1, 1, 1] });
            page.text(margin, 66, (group ? group + ' · ' : '') + 'Year Plan ' + year, { size: 12, color: pdfColor('#c7d2fe') });
            page.text(595 - margin, 66, list.length + (list.length === 1 ? ' event' : ' events'), { size: 11, color: pdfColor('#c7d2fe'), align: 'right' });
            y = 124;
        } else {
            page.text(margin, 36, parishName + ' · Year Plan ' + year, { size: 9, bold: true, color: grey });
            page.line(margin, 44, 595 - margin, 44, { color: line });
            y = 70;
        }
    }

    newPage(true);
    if (!list.length) page.text(margin, y + 10, 'No events planned for ' + year + ' yet.', { size: 12, color: grey });

    let month = -1;
    list.forEach(ev => {
        const d = parseIsoDate(ev.date), titleLines = doc.wrap(ev.title, 255, 10.5, true), rowH = Math.max(26, 10 + titleLines.length * 13);
        const needed = rowH + (d.getMonth() !== month ? 34 : 0);
        if (y + needed > bottom) { newPage(false); month = -1; }
        if (d.getMonth() !== month) {
            month = d.getMonth();
            page.rect(margin, y, 595 - 2 * margin, 22, { fill: pdfColor('#eef2ff') });
            page.text(margin + 8, y + 15, MONTHS[month].toUpperCase() + ' ' + year, { size: 10.5, bold: true, color: pdfColor('#1a4fbd') });
            y += 30;
        }
        const colour = pdfColor(YEAR_PLAN_TYPE_COLOURS[ev.type] || YEAR_PLAN_TYPE_COLOURS.other);
        page.rect(margin, y + 2, 3, rowH - 8, { fill: colour });
        page.text(margin + 12, y + 14, String(d.getDate()).padStart(2, '0'), { size: 15, bold: true, color: navy });
        page.text(margin + 36, y + 14, DAYS[d.getDay()].substring(0, 3), { size: 9.5, color: grey });
        titleLines.forEach((t, i) => page.text(margin + 82, y + 14 + i * 13, t, { size: 10.5, bold: true }));
        page.text(margin + 352, y + 14, ev.time || '', { size: 9.5, color: grey });
        page.text(595 - margin, y + 14, eventTypeLabel(ev.type), { size: 9.5, bold: true, color: colour, align: 'right' });
        if (ev.notes) page.text(margin + 82, y + 14 + titleLines.length * 13 - 2, ev.notes.length > 70 ? ev.notes.slice(0, 67) + '...' : ev.notes, { size: 8.5, color: grey });
        y += rowH + (ev.notes ? 8 : 0);
        page.line(margin, y - 4, 595 - margin, y - 4, { color: line });
    });

    doc.pages.forEach((p, i) => p.text(595 / 2, 826, 'Page ' + (i + 1) + ' of ' + doc.pages.length, { size: 8.5, color: grey, align: 'center' }));
    return doc;
}

async function downloadYearPlanPdf(year) {
    const events = await dbGetAll('events');
    const doc = buildYearPlanPdf(String(year), events, PN(), PARISH.group);
    try {
        await saveBlobFile(doc.toBlob(), PSLUG() + '_Year_Plan_' + year + '.pdf');
    } catch (e) {
        toast('Could not save the PDF: ' + e.message, 'error');
    }
}

