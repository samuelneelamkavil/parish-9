/* ===== features/blog.js ===== */
/**
 * Monthly blog / newsletter export.
 */

/* ══════════════════════════════════════════════
   ATTENDANCE CSV EXPORT
══════════════════════════════════════════════ */
/* ══════════════════════════════════════════════
   BLOG POST GENERATOR
══════════════════════════════════════════════ */
async function generateBlogPost(mode = 'download') {
    const month = parseInt(document.getElementById('blogMonth').value);
    const year = parseInt(document.getElementById('blogYear').value);
    const monthName = MONTHS[month - 1];
    const statusEl = document.getElementById('blogStatus');
    const guideEl = document.getElementById('bloggerGuide');
    if (guideEl)
        guideEl.style.display = 'none';
    statusEl.innerHTML = '<div class="text-sm text-muted" style="text-align:center;padding:10px">⏳ Building your blog post…</div>';
    try {
        /* ── Fetch all data ── */
        const allChildren = await dbGetAll('children');
        const allAtt = await dbGetAll('attendance');
        const allAssign = await dbGetAll('assignments');
        const children = allChildren.filter(c => c.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
        const massA = allAtt.filter(a => a.type === 'mass' && a.month === month && a.year === year);
        const meetA = allAtt.filter(a => a.type === 'meeting' && a.month === month && a.year === year);
        /* ── Section 1: Mass Register grid ──
           Collect all unique (day+massTime) sessions that have attendance data */
        const sessionKeys = new Set();
        massA.forEach(a => {
            if (a.day && a.mt)
                sessionKeys.add(a.day + '||' + a.mt);
        });
        /* Also pull from assignments to show sessions even if all absent */
        allAssign.forEach(a => {
            sessionKeys.add(a.day + '||' + a.mt);
        });
        /* For each session collect all dates in that month */
        const sessions = [];
        sessionKeys.forEach(k => {
            const [day, mt] = k.split('||');
            const dates = getDatesForDay(day, month, year);
            if (dates.length)
                sessions.push({
                    day, mt, dates
                });
        });
        /* Sort sessions by day-of-week then time */
        const dayOrder = {
            Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6
        };
        sessions.sort((a, b) => {
            const dd = dayOrder[a.day] - dayOrder[b.day];
            if (dd !== 0)
                return dd;
            return a.mt.localeCompare(b.mt);
        });
        /* ── Build attendance lookup: cid_date_mt → status ── */
        const attLookup = {};
        massA.forEach(a => {
            attLookup[a.cid + '|' + a.date + '|' + a.mt] = a.status;
        });
        /* ── Section 2: Meetings ── */
        const meetDates = meetA.map(function (a) {
            return a.date;
        }).filter(function (v, i, arr) {
            return arr.indexOf(v) === i;
        }).sort();
        /* ── Section 3: Overall percentages ── */
        const stats = children.map(c => {
            const cm = massA.filter(a => a.cid === c.id);
            const cmp = cm.filter(a => a.status === 'present').length;
            const cml = cm.filter(a => a.status === 'late').length;
            const meet = meetA.filter(a => a.cid === c.id);
            const meetP = meet.filter(a => a.status === 'present').length;
            const meetL = meet.filter(a => a.status === 'late').length;
            const totalSlots = cm.length + meet.length;
            const totalPresent = cmp + cml + meetP + meetL; /* late counts as present for % */
            const pct = totalSlots ? Math.round(totalPresent / totalSlots * 100) : null;
            return {
                name: c.name, massP: cmp, massL: cml, massT: cm.length, meetP, meetL, meetT: meet.length, pct, totalSlots
            };
        }).sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
        /* ══════════════════════════════════════════
           HTML BLOG TEMPLATE
        ══════════════════════════════════════════ */
        const pctColor = p => p >= 80 ? '#059669' : p >= 60 ? 'var(--gold-mid)' : p >= 40 ? '#d97706' : '#dc2626';
        const pctBg = p => p >= 80 ? '#d1fae5' : p >= 60 ? 'var(--gold-pale)' : p >= 40 ? '#fef3c7' : '#fee2e2';
        const statusBadge = s => {
            if (s === 'present')
                return '<span style="display:inline-block;background:#d1fae5;color:#065f46;border-radius:4px;padding:2px 7px;font-size:.65rem;font-weight:700;letter-spacing:.4px">P</span>';
            if (s === 'absent')
                return '<span style="display:inline-block;background:#fee2e2;color:#991b1b;border-radius:4px;padding:2px 7px;font-size:.65rem;font-weight:700;letter-spacing:.4px">A</span>';
            if (s === 'late')
                return '<span style="display:inline-block;background:#fef3c7;color:#92400e;border-radius:4px;padding:2px 7px;font-size:.65rem;font-weight:700;letter-spacing:.4px">L</span>';
            if (s === 'leave')
                return '<span style="display:inline-block;background:var(--purple-pale);color:var(--leave-fg);border-radius:4px;padding:2px 7px;font-size:.65rem;font-weight:700;letter-spacing:.4px">Lv</span>';
            return '<span style="display:inline-block;background:#f1f5f9;color:#94a3b8;border-radius:4px;padding:2px 7px;font-size:.65rem;font-weight:700;letter-spacing:.4px">—</span>';
        };
        /* ── Build Mass Register tables (one per session) ── */
        let massRegisterHTML = '';
        if (sessions.length === 0) {
            massRegisterHTML = '<p style="color:#64748b;font-style:italic;padding:20px 0">No mass attendance data recorded for this month.</p>';
        } else {
            sessions.forEach(({ day, mt, dates }) => {
                /* Only children assigned to this session */
                const assignedCids = allAssign.filter(a => a.day === day && a.mt === mt).map(a => a.cid);
                const sessionChildren = children.filter(c => assignedCids.includes(c.id));
                if (!sessionChildren.length)
                    return;
                /* Count present/total per date for the summary row */
                const dateSummary = dates.map(d => {
                    const ds = fmtDateISO(d);
                    let p = 0, t = sessionChildren.length;
                    sessionChildren.forEach(c => {
                        const st = attLookup[c.id + '|' + ds + '|' + mt];
                        if (st === 'present' || st === 'late')
                            p++;
                    });
                    return {
                        p, t
                    };
                });
                massRegisterHTML += `
        <div style="margin-bottom:36px">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap">
            <div style="background:linear-gradient(135deg,var(--gold),var(--gold-bright));color:#fff;border-radius:10px;padding:8px 18px;font-weight:700;font-size:.88rem;letter-spacing:.3px;box-shadow:0 3px 12px rgba(var(--p-rgb),.3)">⛪ ${day} · ${mt}</div>
            <div style="color:#64748b;font-size:.8rem;font-weight:600">${sessionChildren.length} servers · ${dates.length} masses</div>
          </div>
          <div style="overflow-x:auto;border-radius:12px;box-shadow:0 2px 16px rgba(15,23,42,.09);border:1px solid #e2e8f0">
            <table style="border-collapse:collapse;min-width:100%;font-size:.78rem;background:#fff">
              <thead>
                <tr>
                  <th style="background:linear-gradient(180deg,var(--gold-wash),var(--gold-pale));color:var(--gold-deep);padding:11px 14px;text-align:left;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid var(--gold-soft);position:sticky;left:0;z-index:2;min-width:130px;white-space:nowrap">Name</th>
                  ${dates.map(d => `<th style="background:linear-gradient(180deg,var(--gold-wash),var(--gold-pale));color:var(--gold-deep);padding:11px 10px;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid var(--gold-soft);text-align:center;white-space:nowrap">${fmtShort(d)}<br><span style="font-size:.55rem;font-weight:600;color:#64748b;letter-spacing:.3px">${DAYS[d.getDay()].substring(0, 3)}</span></th>`).join('')}
                  <th style="background:linear-gradient(180deg,var(--gold-wash),var(--gold-pale));color:var(--gold-deep);padding:11px 10px;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid var(--gold-soft);text-align:center;white-space:nowrap">P / T</th>
                  <th style="background:linear-gradient(180deg,var(--gold-wash),var(--gold-pale));color:var(--gold-deep);padding:11px 10px;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid var(--gold-soft);text-align:center;white-space:nowrap">%</th>
                </tr>
              </thead>
              <tbody>
                ${sessionChildren.map((c, ci) => {
                    const rowAtt = dates.map(d => {
                        const ds = fmtDateISO(d);
                        return attLookup[c.id + '|' + ds + '|' + mt] || '';
                    });
                    const rP = rowAtt.filter(s => s === 'present' || s === 'late').length;
                    const rT = dates.length;
                    const rPct = rT ? Math.round(rP / rT * 100) : null;
                    const bg = ci % 2 === 0 ? '#fff' : 'var(--row-alt)';
                    return `<tr>
                    <td style="background:${bg};padding:10px 14px;font-weight:700;font-size:.8rem;color:#1e293b;border-bottom:1px solid #f1f5f9;position:sticky;left:0;z-index:1;white-space:nowrap;border-right:2px solid #e2e8f0">${esc(c.name)}</td>
                    ${rowAtt.map(s => `<td style="background:${bg};padding:8px 6px;text-align:center;border-bottom:1px solid #f1f5f9">${statusBadge(s)}</td>`).join('')}
                    <td style="background:${bg};padding:8px 10px;text-align:center;font-weight:700;font-size:.8rem;color:#334155;border-bottom:1px solid #f1f5f9;white-space:nowrap">${rP}/${rT}</td>
                    <td style="background:${bg};padding:8px 10px;text-align:center;border-bottom:1px solid #f1f5f9">
                      ${rPct !== null ? `<span style="display:inline-block;padding:3px 10px;border-radius:20px;font-size:.72rem;font-weight:700;background:${pctBg(rPct)};color:${pctColor(rPct)}">${rPct}%</span>` : '<span style="color:#94a3b8;font-size:.72rem">—</span>'}
                    </td>
                  </tr>`;
                }).join('')}
                <tr style="background:linear-gradient(90deg,var(--gold-wash),var(--blue-pale))">
                  <td style="padding:9px 14px;font-weight:700;font-size:.72rem;color:var(--gold-deep);text-transform:uppercase;letter-spacing:.6px;border-top:2px solid var(--gold-soft);position:sticky;left:0;background:linear-gradient(90deg,var(--gold-wash),var(--blue-pale));white-space:nowrap">Present Count</td>
                  ${dateSummary.map(ds => `<td style="padding:9px 6px;text-align:center;font-weight:700;font-size:.75rem;color:var(--gold-deep);border-top:2px solid var(--gold-soft)">${ds.p}/${ds.t}</td>`).join('')}
                  <td colspan="2" style="border-top:2px solid var(--gold-soft)"></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>`;
            });
        }
        /* ── Build Meeting Section ── */
        let meetingHTML = '';
        if (meetDates.length === 0) {
            meetingHTML = '<p style="color:#64748b;font-style:italic;padding:20px 0">No meetings recorded for this month.</p>';
        } else {
            /* Summary stats */
            const totalMeetings = meetDates.length;
            const avgAttendance = meetDates.map(ds => {
                const da = meetA.filter(a => a.date === ds);
                const p = da.filter(a => a.status === 'present' || a.status === 'late').length;
                return da.length ? p / da.length : 0;
            });
            const avgPct = avgAttendance.length ? Math.round(avgAttendance.reduce((a, b) => a + b, 0) / avgAttendance.length * 100) : 0;
            meetingHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:24px">
        <div style="background:linear-gradient(135deg,var(--crimson),var(--crimson-bright));border-radius:14px;padding:18px 14px;text-align:center;box-shadow:0 4px 18px rgba(var(--s-rgb),.28)">
          <div style="font-size:2rem;font-weight:700;color:#fff;line-height:1">${totalMeetings}</div>
          <div style="font-size:.62rem;font-weight:700;color:rgba(255,255,255,.85);text-transform:uppercase;letter-spacing:.8px;margin-top:4px">Meetings Held</div>
        </div>
        <div style="background:linear-gradient(135deg,#065f46,#059669);border-radius:14px;padding:18px 14px;text-align:center;box-shadow:0 4px 18px rgba(6,95,70,.28)">
          <div style="font-size:2rem;font-weight:700;color:#fff;line-height:1">${avgPct}%</div>
          <div style="font-size:.62rem;font-weight:700;color:rgba(255,255,255,.85);text-transform:uppercase;letter-spacing:.8px;margin-top:4px">Avg Attendance</div>
        </div>
        <div style="background:linear-gradient(135deg,var(--blue),var(--blue-mid));border-radius:14px;padding:18px 14px;text-align:center;box-shadow:0 4px 18px rgba(14,165,233,.28)">
          <div style="font-size:2rem;font-weight:700;color:#fff;line-height:1">${children.length}</div>
          <div style="font-size:.62rem;font-weight:700;color:rgba(255,255,255,.85);text-transform:uppercase;letter-spacing:.8px;margin-top:4px">Active Servers</div>
        </div>
      </div>
      <div style="overflow-x:auto;border-radius:12px;box-shadow:0 2px 16px rgba(15,23,42,.09);border:1px solid #e2e8f0">
        <table style="border-collapse:collapse;min-width:100%;font-size:.78rem;background:#fff">
          <thead>
            <tr>
              <th style="background:linear-gradient(180deg,var(--crimson-wash),var(--crimson-pale));color:var(--crimson);padding:11px 14px;text-align:left;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid var(--crimson-soft);position:sticky;left:0;min-width:130px;white-space:nowrap">Name</th>
              ${meetDates.map(ds => {
                const d = new Date(ds);
                return `<th style="background:linear-gradient(180deg,var(--crimson-wash),var(--crimson-pale));color:var(--crimson);padding:11px 10px;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid var(--crimson-soft);text-align:center;white-space:nowrap">${d.getDate()}/${month}<br><span style="font-size:.55rem;font-weight:600;color:var(--crimson-bright);letter-spacing:.3px">${DAYS[d.getDay()].substring(0, 3)}</span></th>`;
            }).join('')}
              <th style="background:linear-gradient(180deg,var(--crimson-wash),var(--crimson-pale));color:var(--crimson);padding:11px 10px;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid var(--crimson-soft);text-align:center;white-space:nowrap">P / T</th>
              <th style="background:linear-gradient(180deg,var(--crimson-wash),var(--crimson-pale));color:var(--crimson);padding:11px 10px;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid var(--crimson-soft);text-align:center;white-space:nowrap">%</th>
            </tr>
          </thead>
          <tbody>
            ${children.map((c, ci) => {
                const rowAtt = meetDates.map(ds => {
                    const rec = meetA.find(a => a.cid === c.id && a.date === ds);
                    return rec ? rec.status : '';
                });
                const rP = rowAtt.filter(s => s === 'present' || s === 'late').length;
                const rT = meetDates.length;
                const rPct = rT ? Math.round(rP / rT * 100) : null;
                const bg = ci % 2 === 0 ? '#fff' : 'var(--crimson-wash2)';
                return `<tr>
                <td style="background:${bg};padding:10px 14px;font-weight:700;font-size:.8rem;color:#1e293b;border-bottom:1px solid #f1f5f9;position:sticky;left:0;z-index:1;white-space:nowrap;border-right:2px solid #e2e8f0">${esc(c.name)}</td>
                ${rowAtt.map(s => `<td style="background:${bg};padding:8px 6px;text-align:center;border-bottom:1px solid #f1f5f9">${statusBadge(s)}</td>`).join('')}
                <td style="background:${bg};padding:8px 10px;text-align:center;font-weight:700;font-size:.8rem;color:#334155;border-bottom:1px solid #f1f5f9;white-space:nowrap">${rP}/${rT}</td>
                <td style="background:${bg};padding:8px 10px;text-align:center;border-bottom:1px solid #f1f5f9">
                  ${rPct !== null ? `<span style="display:inline-block;padding:3px 10px;border-radius:20px;font-size:.72rem;font-weight:700;background:${pctBg(rPct)};color:${pctColor(rPct)}">${rPct}%</span>` : '<span style="color:#94a3b8;font-size:.72rem">—</span>'}
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
        }
        /* ── Build Overall Attendance Table ── */
        const overallHTML = `
    <div style="overflow-x:auto;border-radius:12px;box-shadow:0 2px 16px rgba(15,23,42,.09);border:1px solid #e2e8f0">
      <table style="border-collapse:collapse;min-width:100%;font-size:.8rem;background:#fff">
        <thead>
          <tr>
            <th style="background:linear-gradient(180deg,#f0fdf4,#dcfce7);color:#065f46;padding:12px 14px;text-align:left;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid #86efac;white-space:nowrap">#</th>
            <th style="background:linear-gradient(180deg,#f0fdf4,#dcfce7);color:#065f46;padding:12px 14px;text-align:left;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid #86efac;white-space:nowrap">Name</th>
            <th style="background:linear-gradient(180deg,#f0fdf4,#dcfce7);color:#065f46;padding:12px 10px;text-align:center;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid #86efac;white-space:nowrap">Mass P</th>
            <th style="background:linear-gradient(180deg,#f0fdf4,#dcfce7);color:#065f46;padding:12px 10px;text-align:center;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid #86efac;white-space:nowrap">Mass Total</th>
            <th style="background:linear-gradient(180deg,#f0fdf4,#dcfce7);color:#065f46;padding:12px 10px;text-align:center;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid #86efac;white-space:nowrap">Meet P</th>
            <th style="background:linear-gradient(180deg,#f0fdf4,#dcfce7);color:#065f46;padding:12px 10px;text-align:center;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid #86efac;white-space:nowrap">Meet Total</th>
            <th style="background:linear-gradient(180deg,#f0fdf4,#dcfce7);color:#065f46;padding:12px 10px;text-align:center;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid #86efac;white-space:nowrap">Overall %</th>
            <th style="background:linear-gradient(180deg,#f0fdf4,#dcfce7);color:#065f46;padding:12px 10px;text-align:center;font-size:.64rem;font-weight:700;text-transform:uppercase;letter-spacing:.7px;border-bottom:2px solid #86efac;min-width:120px">Attendance Bar</th>
          </tr>
        </thead>
        <tbody>
          ${stats.map((s, i) => {
            const bg = i % 2 === 0 ? '#fff' : '#f0fdf4';
            const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '';
            const pct = s.pct ?? 0;
            return `<tr>
              <td style="background:${bg};padding:10px 14px;font-weight:700;font-size:.88rem;color:#64748b;border-bottom:1px solid #f1f5f9;text-align:center">${medal || ('#' + (i + 1))}</td>
              <td style="background:${bg};padding:10px 14px;font-weight:700;font-size:.84rem;color:#1e293b;border-bottom:1px solid #f1f5f9;white-space:nowrap">${esc(s.name)}</td>
              <td style="background:${bg};padding:10px 10px;text-align:center;font-weight:700;color:#065f46;border-bottom:1px solid #f1f5f9">${s.massP + s.massL}</td>
              <td style="background:${bg};padding:10px 10px;text-align:center;font-weight:600;color:#334155;border-bottom:1px solid #f1f5f9">${s.massT}</td>
              <td style="background:${bg};padding:10px 10px;text-align:center;font-weight:700;color:var(--crimson);border-bottom:1px solid #f1f5f9">${s.meetP + s.meetL}</td>
              <td style="background:${bg};padding:10px 10px;text-align:center;font-weight:600;color:#334155;border-bottom:1px solid #f1f5f9">${s.meetT}</td>
              <td style="background:${bg};padding:10px 10px;text-align:center;border-bottom:1px solid #f1f5f9">
                ${s.pct !== null ? `<span style="display:inline-block;padding:4px 14px;border-radius:20px;font-size:.82rem;font-weight:700;background:${pctBg(pct)};color:${pctColor(pct)};min-width:54px">${pct}%</span>` : '<span style="color:#94a3b8;font-size:.78rem">N/A</span>'}
              </td>
              <td style="background:${bg};padding:10px 14px;border-bottom:1px solid #f1f5f9">
                <div style="background:#e2e8f0;border-radius:100px;height:9px;overflow:hidden;min-width:100px">
                  <div style="height:100%;border-radius:100px;width:${pct}%;background:${pct >= 80 ? 'linear-gradient(90deg,#059669,#34d399)' : pct >= 60 ? 'linear-gradient(90deg,var(--gold-mid),#60a5fa)' : pct >= 40 ? 'linear-gradient(90deg,#d97706,#fbbf24)' : 'linear-gradient(90deg,#dc2626,#f87171)'};transition:width .6s ease"></div>
                </div>
                <div style="font-size:.58rem;color:#94a3b8;margin-top:3px;text-align:right">${s.totalSlots} slots</div>
              </td>
            </tr>`;
        }).join('')}
        </tbody>
      </table>
    </div>`;
        /* ── Legend key ── */
        const legendHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:24px;padding:14px 18px;background:rgba(255,255,255,.7);border:1px solid #e2e8f0;border-radius:12px;align-items:center">
      <span style="font-size:.6rem;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.8px;margin-right:4px">Legend:</span>
      <span style="display:inline-block;background:#d1fae5;color:#065f46;border-radius:4px;padding:2px 9px;font-size:.7rem;font-weight:700">P — Present</span>
      <span style="display:inline-block;background:#fee2e2;color:#991b1b;border-radius:4px;padding:2px 9px;font-size:.7rem;font-weight:700">A — Absent</span>
      <span style="display:inline-block;background:#fef3c7;color:#92400e;border-radius:4px;padding:2px 9px;font-size:.7rem;font-weight:700">L — Late</span>
      <span style="display:inline-block;background:var(--purple-pale);color:var(--leave-fg);border-radius:4px;padding:2px 9px;font-size:.7rem;font-weight:700">Lv — Leave</span>
      <span style="display:inline-block;background:#f1f5f9;color:#94a3b8;border-radius:4px;padding:2px 9px;font-size:.7rem;font-weight:700">— — No Record</span>
    </div>`;
        /* ══════════════════════════════════════════
           FINAL BLOG HTML DOCUMENT
        ══════════════════════════════════════════ */
        const blogHTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>✝ ${esc(PNG())} — ${monthName} ${year} Report</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,600&family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
<style>
${paletteRootCSS()}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
html{font-size:15px;-webkit-font-smoothing:antialiased;scroll-behavior:smooth}
body{
  font-family:'Inter','Segoe UI',Arial,sans-serif;
  background:var(--ivory);
  background-image:
    radial-gradient(ellipse 80% 50% at 0% 0%,rgba(var(--p-rgb),.09) 0%,transparent 60%),
    radial-gradient(ellipse 60% 60% at 100% 100%,rgba(var(--s-rgb),.07) 0%,transparent 60%);
  background-attachment:fixed;
  color:#0f172a;
  min-height:100vh;
}
::-webkit-scrollbar{width:4px;height:4px}
::-webkit-scrollbar-thumb{background:var(--gold-bright);border-radius:4px}
.blog-wrap{max-width:1100px;margin:0 auto;padding:0 16px 60px}

/* ── HERO ── */
.blog-hero{
  background:linear-gradient(145deg,var(--gold-night) 0%,var(--gold) 45%,var(--crimson) 100%);
  border-radius:0 0 32px 32px;
  padding:56px 32px 48px;
  text-align:center;
  position:relative;
  overflow:hidden;
  margin-bottom:36px;
  box-shadow:0 12px 48px rgba(15,23,42,.22);
}
.blog-hero::before{content:'✝';position:absolute;right:-20px;top:-20px;font-size:12rem;color:rgba(255,255,255,.05);font-family:Georgia,serif;pointer-events:none;line-height:1}
.blog-hero::after{content:'';position:absolute;bottom:0;left:0;right:0;height:3px;background:linear-gradient(90deg,var(--gold-bright),var(--crimson-bright),#ec4899,var(--gold-bright));background-size:200% 100%;animation:shimmer 3s linear infinite}
@keyframes shimmer{0%{background-position:0% 0}100%{background-position:200% 0}}
.hero-cross{font-size:2.8rem;margin-bottom:12px;display:block;filter:drop-shadow(0 4px 12px rgba(0,0,0,.3))}
.hero-parish{font-family:'Cormorant Garamond',Georgia,serif;font-size:clamp(1.8rem,5vw,2.8rem);font-weight:700;color:#fff;text-shadow:0 2px 12px rgba(0,0,0,.3);margin-bottom:6px;line-height:1.2}
.hero-sub{font-size:.78rem;font-weight:700;color:rgba(255,255,255,.75);text-transform:uppercase;letter-spacing:2px;margin-bottom:18px}
.hero-badge{display:inline-block;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.3);color:#fff;font-size:.92rem;font-weight:700;padding:8px 24px;border-radius:100px;backdrop-filter:blur(8px);letter-spacing:.5px}
.hero-meta{margin-top:16px;font-size:.68rem;color:rgba(255,255,255,.55);font-weight:500;letter-spacing:.5px}

/* ── SECTION HEADERS ── */
.section-hdr{display:flex;align-items:center;gap:14px;margin:40px 0 20px}
.section-hdr-icon{width:46px;height:46px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:1.3rem;flex-shrink:0;box-shadow:0 4px 14px rgba(0,0,0,.12)}
.section-hdr-icon.blue{background:linear-gradient(135deg,var(--gold),var(--gold-bright))}
.section-hdr-icon.purple{background:linear-gradient(135deg,var(--crimson),var(--crimson-bright))}
.section-hdr-icon.green{background:linear-gradient(135deg,#065f46,#059669)}
.section-hdr-text{}
.section-hdr-title{font-family:'Cormorant Garamond',Georgia,serif;font-size:1.55rem;font-weight:700;color:#0f172a;line-height:1.2}
.section-hdr-desc{font-size:.72rem;color:#64748b;font-weight:500;margin-top:2px;letter-spacing:.2px}
.section-hdr-line{flex:1;height:2px;background:linear-gradient(90deg,rgba(var(--p-rgb),.3),transparent);border-radius:2px;margin-left:6px}

/* ── CARDS ── */
.blog-card{background:rgba(255,255,255,.92);backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.7);border-radius:20px;padding:24px;margin-bottom:20px;box-shadow:0 2px 20px rgba(15,23,42,.07),0 0 0 1px rgba(255,255,255,.5)}

/* ── STATS ROW ── */
.stats-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;margin-bottom:28px}

/* ── OVERALL TABLE RANK MEDALS ── */
.rank-gold{color:#b45309;font-size:1.1rem}
.rank-silver{color:#6b7280;font-size:1.1rem}
.rank-bronze{color:#92400e;font-size:1.1rem}

/* ── FOOTER ── */
.blog-footer{text-align:center;padding:32px 16px;color:#94a3b8;font-size:.72rem;border-top:1px solid rgba(var(--p-rgb),.12);margin-top:48px;letter-spacing:.4px}
.blog-footer strong{color:var(--gold)}

/* ── RESPONSIVE ── */
@media(max-width:640px){
  .blog-hero{padding:36px 18px 36px;border-radius:0 0 20px 20px}
  .blog-card{padding:16px}
  .section-hdr{gap:10px}
}
@media print{
  body{background:#fff!important}
  .blog-hero{background:var(--gold)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .blog-card{box-shadow:none!important;border:1px solid #e2e8f0!important}
}
</style>
</head>
<body>
<div class="blog-wrap">

  <!-- HERO -->
  <div class="blog-hero">
    <span class="hero-cross">✝</span>
    <div class="hero-parish">${esc(PN())}<br>${esc(PARISH.group || 'Altar Boys')}</div>
    <div class="hero-sub">Attendance Report</div>
    <div class="hero-badge">📅 ${monthName} ${year}</div>
    <div class="hero-meta">Generated on ${new Date().toLocaleDateString('en-IN', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
        })} · ${esc(PNG())} Manager</div>
  </div>

  <!-- ═══════════════════════════════════════
       SECTION 1 · MASS ATTENDANCE REGISTER
  ═══════════════════════════════════════ -->
  <div class="section-hdr">
    <div class="section-hdr-icon blue">⛪</div>
    <div class="section-hdr-text">
      <div class="section-hdr-title">Mass Attendance Register</div>
      <div class="section-hdr-desc">${monthName} ${year} · All sessions · P = Present &nbsp;A = Absent &nbsp;L = Late &nbsp;Lv = Leave</div>
    </div>
    <div class="section-hdr-line"></div>
  </div>
  ${legendHTML}
  <div class="blog-card">
    ${massRegisterHTML}
  </div>

  <!-- ═══════════════════════════════════════
       SECTION 2 · MEETING ATTENDANCE
  ═══════════════════════════════════════ -->
  <div class="section-hdr">
    <div class="section-hdr-icon purple">📋</div>
    <div class="section-hdr-text">
      <div class="section-hdr-title">Meeting Attendance</div>
      <div class="section-hdr-desc">${meetDates.length} meeting${meetDates.length !== 1 ? 's' : ''} held in ${monthName} ${year}</div>
    </div>
    <div class="section-hdr-line" style="background:linear-gradient(90deg,rgba(var(--s-rgb),.3),transparent)"></div>
  </div>
  <div class="blog-card">
    ${meetingHTML}
  </div>

  <!-- ═══════════════════════════════════════
       SECTION 3 · OVERALL ATTENDANCE SUMMARY
  ═══════════════════════════════════════ -->
  <div class="section-hdr">
    <div class="section-hdr-icon green">🏆</div>
    <div class="section-hdr-text">
      <div class="section-hdr-title">Overall Attendance Summary</div>
      <div class="section-hdr-desc">Combined mass + meeting attendance · Ranked by overall % · Late counted as Present</div>
    </div>
    <div class="section-hdr-line" style="background:linear-gradient(90deg,rgba(6,95,70,.3),transparent)"></div>
  </div>
  <div class="blog-card">
    ${overallHTML}
  </div>

  <!-- FOOTER -->
  <div class="blog-footer">
    ✝ <strong>${esc(PNG())}</strong> · ${monthName} ${year} Attendance Report<br>
    Generated by ${esc(PNG())} Manager · By Samuel Neelamkavil
  </div>

</div>
</body>
</html>`;
        /* ── Build the Blogger-compatible version (body content only, inline styles) ── */
        /* Blogger strips <html>/<head>/<body> and <style> blocks — we embed everything inline
           and wrap in a single container div so it renders perfectly inside a Blogger post */
        const bloggerHTML = `<div style="font-family:'Inter',Arial,sans-serif;max-width:100%;color:#0f172a;line-height:1.5">

<!-- HERO BANNER -->
<div style="background:linear-gradient(145deg,var(--gold-night) 0%,var(--gold) 45%,var(--crimson) 100%);border-radius:16px;padding:40px 24px 36px;text-align:center;margin-bottom:32px;box-shadow:0 8px 32px rgba(15,23,42,.2)">
  <div style="font-size:2.2rem;margin-bottom:8px">✝</div>
  <div style="font-size:clamp(1.5rem,4vw,2.2rem);font-weight:700;color:#fff;margin-bottom:6px;line-height:1.2">${esc(PNG())}</div>
  <div style="font-size:.72rem;font-weight:700;color:rgba(255,255,255,.7);text-transform:uppercase;letter-spacing:2px;margin-bottom:14px">Attendance Report</div>
  <div style="display:inline-block;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.3);color:#fff;font-size:.92rem;font-weight:700;padding:8px 24px;border-radius:100px;letter-spacing:.5px">📅 ${monthName} ${year}</div>
  <div style="margin-top:12px;font-size:.65rem;color:rgba(255,255,255,.5)">${new Date().toLocaleDateString('en-IN', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
        })}</div>
</div>

<!-- SECTION 1: MASS REGISTER -->
<div style="display:flex;align-items:center;gap:12px;margin:32px 0 16px;flex-wrap:wrap">
  <div style="background:linear-gradient(135deg,var(--gold),var(--gold-bright));border-radius:12px;width:42px;height:42px;display:flex;align-items:center;justify-content:center;font-size:1.2rem;flex-shrink:0">⛪</div>
  <div>
    <div style="font-size:1.35rem;font-weight:700;color:#0f172a">Mass Attendance Register</div>
    <div style="font-size:.7rem;color:#64748b;margin-top:2px">${monthName} ${year} · All sessions</div>
  </div>
</div>
${legendHTML.replace(/class="[^"]*"/g, '')}
<div style="background:rgba(255,255,255,.95);border:1px solid #e2e8f0;border-radius:16px;padding:20px;margin-bottom:24px;box-shadow:0 2px 16px rgba(15,23,42,.06)">
  ${massRegisterHTML}
</div>

<!-- SECTION 2: MEETINGS -->
<div style="display:flex;align-items:center;gap:12px;margin:32px 0 16px;flex-wrap:wrap">
  <div style="background:linear-gradient(135deg,var(--crimson),var(--crimson-bright));border-radius:12px;width:42px;height:42px;display:flex;align-items:center;justify-content:center;font-size:1.2rem;flex-shrink:0">📋</div>
  <div>
    <div style="font-size:1.35rem;font-weight:700;color:#0f172a">Meeting Attendance</div>
    <div style="font-size:.7rem;color:#64748b;margin-top:2px">${meetDates.length} meeting${meetDates.length !== 1 ? 's' : ''} held in ${monthName} ${year}</div>
  </div>
</div>
<div style="background:rgba(255,255,255,.95);border:1px solid #e2e8f0;border-radius:16px;padding:20px;margin-bottom:24px;box-shadow:0 2px 16px rgba(15,23,42,.06)">
  ${meetingHTML}
</div>

<!-- SECTION 3: OVERALL SUMMARY -->
<div style="display:flex;align-items:center;gap:12px;margin:32px 0 16px;flex-wrap:wrap">
  <div style="background:linear-gradient(135deg,#065f46,#059669);border-radius:12px;width:42px;height:42px;display:flex;align-items:center;justify-content:center;font-size:1.2rem;flex-shrink:0">🏆</div>
  <div>
    <div style="font-size:1.35rem;font-weight:700;color:#0f172a">Overall Attendance Summary</div>
    <div style="font-size:.7rem;color:#64748b;margin-top:2px">Combined mass + meeting · Ranked by % · Late counted as Present</div>
  </div>
</div>
<div style="background:rgba(255,255,255,.95);border:1px solid #e2e8f0;border-radius:16px;padding:20px;margin-bottom:24px;box-shadow:0 2px 16px rgba(15,23,42,.06)">
  ${overallHTML}
</div>

<!-- FOOTER -->
<div style="text-align:center;padding:24px 16px;color:#94a3b8;font-size:.7rem;border-top:1px solid #e2e8f0;margin-top:32px">
  ✝ <strong style="color:var(--gold)">${esc(PNG())}</strong> · ${monthName} ${year} Attendance Report<br>
  Generated by ${esc(PNG())} Manager · By Samuel Neelamkavil
</div>

</div>`;
        /* ── MODE: Download full HTML file ── */
        if (mode === 'download') {
            const blob = new Blob([blogHTML], {
                type: 'text/html;charset=utf-8'
            });
            await saveBlobFile(blob, 'ParishBlog_' + monthName + '_' + year + '.html');
            await auditLog('BLOG_EXPORT', 'Blog HTML downloaded for ' + monthName + ' ' + year);
            statusEl.innerHTML = `<div style="background:#d1fae5;border:1px solid #6ee7b7;border-radius:12px;padding:14px 18px;display:flex;align-items:center;gap:10px"><span style="font-size:1.2rem">✅</span><div><div style="font-weight:700;color:#065f46;font-size:.88rem">Downloaded!</div><div style="font-size:.75rem;color:#059669;margin-top:2px">ParishBlog_${monthName}_${year}.html</div></div></div>`;
            toast('Blog HTML downloaded!', 'success');
            /* ── MODE: Copy for Blogger ── */
        } else if (mode === 'blogger') {
            try {
                await navigator.clipboard.writeText(bloggerHTML);
            } catch (e) {
                /* Fallback for older Android browsers */
                const ta = document.createElement('textarea');
                ta.value = bloggerHTML;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            await auditLog('BLOG_EXPORT', 'Blogger HTML copied for ' + monthName + ' ' + year);
            statusEl.innerHTML = `<div style="background:linear-gradient(135deg,rgba(232,82,26,.08),rgba(255,112,67,.05));border:1px solid rgba(232,82,26,.25);border-radius:12px;padding:14px 18px;display:flex;align-items:center;gap:10px"><span style="font-size:1.4rem">📋</span><div><div style="font-weight:700;color:#bf360c;font-size:.9rem">Copied to clipboard!</div><div style="font-size:.74rem;color:#e64a19;margin-top:3px">${monthName} ${year} report ready to paste into Blogger HTML editor.</div></div></div>`;
            if (guideEl)
                guideEl.style.display = 'block';
            toast('Blogger HTML copied! Paste into Blogger HTML editor.', 'success');
        }
    } catch (err) {
        console.error(err);
        statusEl.innerHTML = '<div style="background:#fee2e2;border:1px solid #fca5a5;border-radius:12px;padding:14px 18px;color:#991b1b;font-size:.84rem;font-weight:600">❌ Error: ' + err.message + '</div>';
        toast('Blog generation failed: ' + err.message, 'error');
    }
}

