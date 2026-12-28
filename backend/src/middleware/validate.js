import { AppError } from '../lib/errors.js';

// Checks one part of the request and keeps only known fields in req.valid.
export function validate(part, schema) {
  const handler = (req, res, next) => {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const fields = {};
      for (const issue of result.error.issues) {
        fields[issue.path.join('.') || part] ??= issue.message;
      }
      throw new AppError(400, 'INVALID_INPUT', 'Please check the highlighted fields.', fields);
    }
    req.valid = { ...req.valid, [part]: result.data };
    next();
  };
  handler.check = { part, schema }; // read by the API documentation
  return handler;
}
