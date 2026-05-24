// TC-U-40..U-43: Глобал error handler-ийн тест (FR-2).

import { errorHandler } from '../middlewares/error-handler';
import { HttpError, httpError } from '../core/errors';

function mkRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

beforeAll(() => {
  // 500-ийн тест дотор console.error-г дуугүй болгох
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => {
  console.error.mockRestore();
});

describe('errorHandler (FR-2)', () => {
  test('TC-U-40 — HttpError(404) → res.status(404) + {error,details}', () => {
    const res = mkRes();
    const err = httpError(404, 'Match not found');
    errorHandler(err, {}, res, () => {});
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Match not found',
      details: undefined,
    });
  });

  test('HttpError-д details (массив) дамжуулсан хадгалагдана', () => {
    const res = mkRes();
    const err = new HttpError(400, 'Validation error', ['"name" is required']);
    errorHandler(err, {}, res, () => {});
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Validation error',
      details: ['"name" is required'],
    });
  });

  test('TC-U-41 — SequelizeValidationError → 400 + details массив', () => {
    const res = mkRes();
    const err = {
      name: 'SequelizeValidationError',
      errors: [{ message: 'name cannot be null' }, { message: 'email must be valid' }],
    };
    errorHandler(err, {}, res, () => {});
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Validation error',
      details: ['name cannot be null', 'email must be valid'],
    });
  });

  test('TC-U-42 — SequelizeUniqueConstraintError → 409', () => {
    const res = mkRes();
    const err = {
      name: 'SequelizeUniqueConstraintError',
      errors: [{ message: 'email must be unique' }],
    };
    errorHandler(err, {}, res, () => {});
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Unique constraint violation',
      details: ['email must be unique'],
    });
  });

  test('TC-U-43 — Үл мэдэгдэх Error → 500 + Internal server error', () => {
    const res = mkRes();
    const err = new Error('boom');
    errorHandler(err, {}, res, () => {});
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
  });
});
