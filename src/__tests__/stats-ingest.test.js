// TC-U-60..U-63: rally event-ийг per-player line болгож нэгтгэх логик
// (FR-9 — статистикийн dashboard, тайлан).

import { emptyLine, ingest, finalize } from '../services/stats';

describe('ingest — rally event-ийг тоо болгож нэгтгэх (FR-9)', () => {
  test('TC-U-60 — ATTACK KILL нь kills, attempts, points-ийг нэмнэ', () => {
    const line = emptyLine();
    ingest(line, { type: 'ATTACK', result: 'KILL' });
    expect(line.attack.kills).toBe(1);
    expect(line.attack.attempts).toBe(1);
    expect(line.points).toBe(1);
  });

  test('ATTACK ERROR нь errors+1, attempts+1 (points-д нөлөөгүй)', () => {
    const line = emptyLine();
    ingest(line, { type: 'ATTACK', result: 'ERROR' });
    expect(line.attack.errors).toBe(1);
    expect(line.attack.attempts).toBe(1);
    expect(line.points).toBe(0);
  });

  test('ATTACK BLOCKED нь blocked+1, attempts+1', () => {
    const line = emptyLine();
    ingest(line, { type: 'ATTACK', result: 'BLOCKED' });
    expect(line.attack.blocked).toBe(1);
    expect(line.attack.attempts).toBe(1);
    expect(line.points).toBe(0);
  });

  test('TC-U-61 — SERVE ACE / SERVE ERROR / SERVE IN', () => {
    const line = emptyLine();
    ingest(line, { type: 'SERVE', result: 'ACE' });
    ingest(line, { type: 'SERVE', result: 'ERROR' });
    ingest(line, { type: 'SERVE', result: 'IN' });
    expect(line.serve.aces).toBe(1);
    expect(line.serve.errors).toBe(1);
    expect(line.serve.in).toBe(1);
    expect(line.serve.attempts).toBe(3);
    expect(line.points).toBe(1); // зөвхөн ACE points нэмнэ
  });

  test('TC-U-62 — BLOCK STUFF/TOUCH/ERROR', () => {
    const line = emptyLine();
    ingest(line, { type: 'BLOCK', result: 'STUFF' });
    ingest(line, { type: 'BLOCK', result: 'TOUCH' });
    ingest(line, { type: 'BLOCK', result: 'ERROR' });
    expect(line.block.stuffs).toBe(1);
    expect(line.block.touches).toBe(1);
    expect(line.block.errors).toBe(1);
    expect(line.points).toBe(1);
  });

  test('DIG GOOD / ERROR', () => {
    const line = emptyLine();
    ingest(line, { type: 'DIG', result: 'GOOD' });
    ingest(line, { type: 'DIG', result: 'ERROR' });
    expect(line.dig.good).toBe(1);
    expect(line.dig.errors).toBe(1);
    expect(line.dig.total).toBe(2);
  });

  test('RECEPTION receptionQuality average', () => {
    const line = emptyLine();
    ingest(line, { type: 'RECEPTION', result: 'GOOD', receptionQuality: 3 });
    ingest(line, { type: 'RECEPTION', result: 'GOOD', receptionQuality: 2 });
    ingest(line, { type: 'RECEPTION', result: 'ERROR' });
    expect(line.reception.good).toBe(2);
    expect(line.reception.errors).toBe(1);
    expect(line.reception.total).toBe(3);
    finalize(line);
    expect(line.reception.passingAvg).toBe(2.5);
  });

  test('BHE → bhe.errors+1 (тоглогчид сөрөг)', () => {
    const line = emptyLine();
    ingest(line, { type: 'BHE', result: 'ERROR' });
    expect(line.bhe.errors).toBe(1);
  });

  test('Үл мэдэгдэх event төрөл нь тоонд нөлөөлөхгүй', () => {
    const line = emptyLine();
    const before = JSON.stringify(line);
    ingest(line, { type: 'TIMEOUT', result: 'X' });
    expect(JSON.stringify(line)).toBe(before);
  });
});

describe('finalize — % бодолт (FR-9)', () => {
  test('TC-U-63a — hitPercent = (kills - errors) / attempts', () => {
    const line = emptyLine();
    // 10 attempts: 5 kills, 1 error, 2 blocked, 2 in_play
    for (let i = 0; i < 5; i++) ingest(line, { type: 'ATTACK', result: 'KILL' });
    ingest(line, { type: 'ATTACK', result: 'ERROR' });
    ingest(line, { type: 'ATTACK', result: 'BLOCKED' });
    ingest(line, { type: 'ATTACK', result: 'BLOCKED' });
    ingest(line, { type: 'ATTACK', result: 'IN_PLAY' });
    ingest(line, { type: 'ATTACK', result: 'IN_PLAY' });
    finalize(line);
    expect(line.attack.attempts).toBe(10);
    expect(line.attack.hitPercent).toBeCloseTo(0.4, 5);   // (5-1)/10
    expect(line.attack.killPercent).toBeCloseTo(0.5, 5);  // 5/10
  });

  test('TC-U-63b — attempts=0 үед hitPercent 0 хэвээр (NaN биш)', () => {
    const line = emptyLine();
    finalize(line);
    expect(line.attack.hitPercent).toBe(0);
    expect(line.attack.killPercent).toBe(0);
    expect(line.serve.acePercent).toBe(0);
    expect(line.reception.passingAvg).toBe(0);
  });

  test('serve.acePercent = aces / attempts', () => {
    const line = emptyLine();
    ingest(line, { type: 'SERVE', result: 'ACE' });
    ingest(line, { type: 'SERVE', result: 'IN' });
    ingest(line, { type: 'SERVE', result: 'IN' });
    ingest(line, { type: 'SERVE', result: 'IN' });
    finalize(line);
    expect(line.serve.acePercent).toBeCloseTo(0.25, 5);
  });

  test('finalize нь _passSum / _passN-ийг устгана', () => {
    const line = emptyLine();
    ingest(line, { type: 'RECEPTION', result: 'GOOD', receptionQuality: 4 });
    finalize(line);
    expect(line.reception).not.toHaveProperty('_passSum');
    expect(line.reception).not.toHaveProperty('_passN');
  });
});
