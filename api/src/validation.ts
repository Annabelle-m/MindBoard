import { z } from 'zod';
import { ApiError } from './errors.ts';

/** Texte obligatoire, sans espaces autour. PostgreSQL n'accepte pas le caractère nul dans un texte. */
export const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\u0000]*$/);

/** Valide un corps de requête. En cas d'échec, lève un 400 qui liste les champs en cause (docs/api.md). */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;

  const issues = new Map<string, string>();
  for (const issue of result.error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) issues.set(key, 'unknown');
      continue;
    }
    const field = issue.path.join('.') || 'body';
    if (!issues.has(field)) issues.set(field, issueName(issue, body));
  }
  const details = [...issues].map(([field, issue]) => ({ field, issue }));
  throw new ApiError(400, 'VALIDATION_ERROR', 'Certains champs sont absents ou invalides.', details);
}

function issueName(issue: z.core.$ZodIssue, body: unknown): string {
  if (issue.code !== 'invalid_type') return issue.code;
  const value = issue.path.reduce<unknown>((parent, key) => (parent as Record<PropertyKey, unknown> | null)?.[key], body);
  return value === undefined ? 'required' : 'invalid_type';
}
