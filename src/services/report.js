// Builds match reports as PDF and Excel from buildMatchStats() output.
// Both report types are streamed straight to the response — no temp files,
// no Cloudinary persistence (per the design decision in chat).

import PDFDocument from 'pdfkit';
import * as XLSX from 'xlsx';
import { buildMatchStats } from './stats';

const fmtPct = (v) => `${(v * 100).toFixed(1)}%`;
const fmtSigned = (v) => `${(v * 100).toFixed(1)}%`;

function statsRow(s) {
  return {
    K: s.attack.kills, E: s.attack.errors, TA: s.attack.attempts, 'Hit%': fmtSigned(s.attack.hitPercent),
    A: s.set.good, SE: s.serve.errors, ACE: s.serve.aces,
    BS: s.block.stuffs, BE: s.block.errors,
    DIG: s.dig.good,
    REC: s.reception.good, 'REC-E': s.reception.errors,
    BHE: s.bhe.errors,
    PTS: s.points,
  };
}

// ---------------- PDF ----------------------------------------------------

export async function pdfMatchReport(matchId, res) {
  const data = await buildMatchStats(matchId);
  const m = data.match;

  const doc = new PDFDocument({ size: 'A4', margin: 36, info: { Title: `Match ${m.id} report` } });
  doc.pipe(res);

  // Header
  doc.fontSize(20).fillColor('#1A3E8C').text('Тоглолтын тайлан', { align: 'left' });
  doc.fontSize(10).fillColor('#666')
    .text(`Match ID: ${m.id}  ·  ${m.scheduledAt ? new Date(m.scheduledAt).toLocaleString() : ''}  ·  Status: ${m.status}`);
  if (m.venue) doc.text(`Venue: ${m.venue}`);
  doc.moveDown(0.6);

  // Score band
  const sx = doc.page.width - 72;
  doc.fontSize(16).fillColor('#0E1538');
  doc.text(`${m.homeTeam?.name || 'Home'}    ${m.setsWonHome} : ${m.setsWonAway}    ${m.awayTeam?.name || 'Away'}`,
    36, doc.y, { width: sx, align: 'center' });
  if (m.winnerSide) {
    doc.moveDown(0.2);
    doc.fontSize(11).fillColor('#FF6B2C')
      .text(`Winner: ${m.winnerSide === 'HOME' ? m.homeTeam?.name : m.awayTeam?.name}`, { align: 'center' });
  }
  doc.moveDown(0.6);
  doc.fillColor('#0E1538');

  function teamBlock(label, players, totals) {
    doc.fontSize(13).fillColor('#1A3E8C').text(label, { underline: false });
    doc.moveDown(0.2);

    const cols = ['#', 'Тоглогч', 'K', 'E', 'TA', 'Hit%', 'A', 'ACE', 'SE', 'BS', 'BE', 'DIG', 'REC', 'BHE', 'PTS'];
    const colWidths = [22, 116, 28, 28, 32, 44, 28, 32, 28, 28, 28, 32, 32, 28, 32];
    const startX = 36;
    let y = doc.y;

    // Header row
    doc.fontSize(9).fillColor('#fff');
    let x = startX;
    cols.forEach((c, i) => {
      doc.rect(x, y, colWidths[i], 16).fill('#1A3E8C');
      doc.fillColor('#fff').text(c, x + 3, y + 4, { width: colWidths[i] - 6, align: 'left' });
      x += colWidths[i];
    });
    y += 16;
    doc.fillColor('#0E1538');

    const drawRow = (cells, bold) => {
      x = startX;
      doc.fontSize(9);
      cells.forEach((c, i) => {
        doc.rect(x, y, colWidths[i], 14).strokeColor('#e5e7eb').stroke();
        doc.fillColor(bold ? '#1817A8' : '#0E1538')
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .text(String(c ?? ''), x + 3, y + 3, { width: colWidths[i] - 6, ellipsis: true });
        x += colWidths[i];
      });
      y += 14;
      if (y > doc.page.height - 80) { doc.addPage(); y = 36; }
    };

    for (const p of players) {
      const r = statsRow(p.stats);
      drawRow([
        p.jerseyNumber ?? '—',
        p.fullName,
        r.K, r.E, r.TA, r['Hit%'],
        r.A, r.ACE, r.SE, r.BS, r.BE, r.DIG, r.REC, r.BHE, r.PTS,
      ]);
    }
    // Totals
    const t = statsRow(totals);
    drawRow([
      '',
      'Багийн нийлбэр',
      t.K, t.E, t.TA, t['Hit%'],
      t.A, t.ACE, t.SE, t.BS, t.BE, t.DIG, t.REC, t.BHE, t.PTS,
    ], true);

    doc.y = y + 12;
    doc.font('Helvetica');
  }

  teamBlock(`${m.homeTeam?.name || 'Home'} (${m.setsWonHome} сет)`, data.homePlayers, data.teamTotals.home);
  doc.moveDown(0.4);
  teamBlock(`${m.awayTeam?.name || 'Away'} (${m.setsWonAway} сет)`, data.awayPlayers, data.teamTotals.away);

  // Footer
  doc.moveDown(1).fontSize(8).fillColor('#666')
    .text(`Generated ${new Date().toLocaleString()} · Volley Live`, { align: 'right' });

  doc.end();
}

// ---------------- Excel --------------------------------------------------

export async function xlsxMatchReport(matchId, res) {
  const data = await buildMatchStats(matchId);
  const m = data.match;

  const wb = XLSX.utils.book_new();

  // Summary sheet
  const summary = [
    ['Match ID', m.id],
    ['Status', m.status],
    ['Venue', m.venue || ''],
    ['Scheduled', m.scheduledAt || ''],
    ['Finished', m.finishedAt || ''],
    [],
    [m.homeTeam?.name || 'Home', m.setsWonHome, '', m.awayTeam?.name || 'Away', m.setsWonAway],
    ['Winner', m.winnerSide ? (m.winnerSide === 'HOME' ? m.homeTeam?.name : m.awayTeam?.name) : ''],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Match');

  function sheetForSide(label, players, totals) {
    const rows = [];
    rows.push(['#', 'Тоглогч', 'Position', 'L',
      'K', 'E', 'TA', 'Hit%',
      'Aces', 'Serve E', 'Serve TA',
      'Block Stuff', 'Block E', 'Block Touch',
      'Dig Good', 'Dig E',
      'Rec Good', 'Rec E', 'Rec Avg',
      'Set Good', 'Set E',
      'BHE', 'Points',
    ]);
    const make = (p, s) => [
      p?.jerseyNumber ?? '',
      p?.fullName ?? '',
      p?.position ?? '',
      p?.isLibero ? 'L' : '',
      s.attack.kills, s.attack.errors, s.attack.attempts, +(s.attack.hitPercent * 100).toFixed(1),
      s.serve.aces, s.serve.errors, s.serve.attempts,
      s.block.stuffs, s.block.errors, s.block.touches,
      s.dig.good, s.dig.errors,
      s.reception.good, s.reception.errors, +s.reception.passingAvg.toFixed(2),
      s.set.good, s.set.errors,
      s.bhe.errors, s.points,
    ];
    for (const p of players) rows.push(make(p, p.stats));
    rows.push(['', 'Багийн нийлбэр', '', '', ...make({}, totals).slice(4)]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), label);
  }

  sheetForSide(`${(m.homeTeam?.shortName || 'HOME').slice(0, 28)}`, data.homePlayers, data.teamTotals.home);
  sheetForSide(`${(m.awayTeam?.shortName || 'AWAY').slice(0, 28)}`, data.awayPlayers, data.teamTotals.away);

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="match-${m.id}-report.xlsx"`);
  res.send(buf);
}
