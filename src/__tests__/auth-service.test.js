// TC-U-10..U-13: цэвэр (DB-гүй) auth helper-ийн тестүүд.
// Холбоо:  FR-1, NFR-S2 (bcrypt cost >= 10), UC-001.

import { hashPassword, verifyPassword, publicUser } from '../services/auth';

describe('hashPassword / verifyPassword (NFR-S2, FR-1, UC-001)', () => {
  test('TC-U-10 — hashPassword нь bcrypt prefix "$2"-оор эхэлсэн hash-ийг буцаана', async () => {
    const hash = await hashPassword('correct-horse-battery-staple');
    expect(typeof hash).toBe('string');
    expect(hash.startsWith('$2')).toBe(true);
    // bcrypt-ийн cost factor: prefix "$2b$10$" / "$2a$10$" гэх мэт.
    // services/auth.js ROUNDS=10, тиймээс "$2b$10" эсвэл "$2a$10".
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
  });

  test('TC-U-11 — verifyPassword: зөв нууц үгэнд true, бурууд false, null hash-д false', async () => {
    const hash = await hashPassword('p@ssw0rd');
    await expect(verifyPassword('p@ssw0rd', hash)).resolves.toBe(true);
    await expect(verifyPassword('wrong', hash)).resolves.toBe(false);
    await expect(verifyPassword('anything', null)).resolves.toBe(false);
    await expect(verifyPassword('anything', undefined)).resolves.toBe(false);
  });

  test('TC-U-12 — hashPassword нь нэг нууц үгэнд өөр salt үүсгэнэ', async () => {
    const a = await hashPassword('same-input');
    const b = await hashPassword('same-input');
    expect(a).not.toBe(b);
    // Гэхдээ хоёулаа адил нууц үгийг таних ёстой.
    await expect(verifyPassword('same-input', a)).resolves.toBe(true);
    await expect(verifyPassword('same-input', b)).resolves.toBe(true);
  });
});

describe('publicUser (NFR-S1 нууцлал)', () => {
  test('TC-U-13 — passwordHash, googleId-ийг гадагш буцаахгүй', () => {
    const dbUser = {
      id: 7, name: 'Жавхлан', email: 'j@example.com', role: 'ADMIN',
      isActive: true, provider: 'local', picture: null,
      createdAt: new Date('2025-01-01'), updatedAt: new Date('2025-02-01'),
      // эдгээр талбарууд гадагш гарах ёсгүй:
      passwordHash: '$2b$10$secret-hash-value',
      googleId: '102938',
    };
    const pub = publicUser(dbUser);
    expect(pub).toEqual({
      id: 7, name: 'Жавхлан', email: 'j@example.com', role: 'ADMIN',
      isActive: true, provider: 'local', picture: null,
      createdAt: dbUser.createdAt, updatedAt: dbUser.updatedAt,
    });
    expect(pub).not.toHaveProperty('passwordHash');
    expect(pub).not.toHaveProperty('googleId');
  });

  test('publicUser(null) → null', () => {
    expect(publicUser(null)).toBeNull();
    expect(publicUser(undefined)).toBeNull();
  });
});
