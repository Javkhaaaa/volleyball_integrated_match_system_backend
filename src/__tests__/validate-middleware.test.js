// TC-U-30..U-32: Joi-н validate middleware (FR-5).

import Joi from 'joi';
import { validate } from '../middlewares/validate';
import { HttpError } from '../core/errors';

const schema = Joi.object({
  name: Joi.string().min(2).required(),
  age: Joi.number().integer().min(0).required(),
});

describe('validate middleware (FR-5)', () => {
  test('TC-U-30 — Зөв payload-д cleaned обьект үлдэнэ, next() алдаагүй', () => {
    const req = { body: { name: 'Ариунаа', age: 23, extra: 'should-be-stripped' } };
    const next = jest.fn();
    validate(schema)(req, {}, next);
    expect(next).toHaveBeenCalledWith();
    expect(req.body).toEqual({ name: 'Ариунаа', age: 23 });
    expect(req.body).not.toHaveProperty('extra');
  });

  test('TC-U-31 — Алдаатай payload → HttpError 400 + details массив', () => {
    const req = { body: { name: 'A', age: -1 } };
    const next = jest.fn();
    validate(schema)(req, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(400);
    expect(err.message).toBe('Validation error');
    expect(Array.isArray(err.details)).toBe(true);
    expect(err.details.length).toBeGreaterThanOrEqual(2);
  });

  test('TC-U-32 — validate(schema, "query") нь req.query-г шалгана', () => {
    const querySchema = Joi.object({ id: Joi.number().integer().required() });
    const req = { query: { id: '7' } }; // string-ыг Joi number болгож coerce хийнэ.
    const next = jest.fn();
    validate(querySchema, 'query')(req, {}, next);
    expect(next).toHaveBeenCalledWith();
    expect(req.query.id).toBe(7);
  });

  test('Required талбар дутсан → 400', () => {
    const req = { body: { name: 'Ariunaa' } };
    const next = jest.fn();
    validate(schema)(req, {}, next);
    expect(next.mock.calls[0][0].status).toBe(400);
  });
});
