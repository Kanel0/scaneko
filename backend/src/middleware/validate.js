import { badRequest } from '../utils/errors.js';

export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw badRequest('VALIDATION_ERROR', 'Données invalides', issues);
  }
  return result.data;
}
