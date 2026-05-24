import { httpError } from '../core/errors';

export const validate = (schema, where = 'body') => (req, res, next) => {
  const { error, value } = schema.validate(req[where], { abortEarly: false, stripUnknown: true });
  if (error) {
    return next(httpError(400, 'Validation error', error.details.map(d => d.message)));
  }
  req[where] = value;
  next();
};
