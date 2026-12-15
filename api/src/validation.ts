import { z } from 'zod';
import { ApiError } from './errors.ts';

/** Texte obligatoire, sans espaces autour. PostgreSQL n'accepte pas le caractère nul dans un texte. */
export const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\u0000]*$/);

/** Identifiant dans un corps JSON. */
export const id = z.int().positive();

/** Identifiant dans une URL, où tout est du texte. 15 chiffres au plus : reste exact en nombre JavaScript. */
export const pathId = z.string().regex(/^[1-9]\d{0,14}$/).transform(Number);
export const idParams = z.strictObject({ id: pathId });

/** Valide un corps, des paramètres ou un filtre. En cas d'échec, lève un 400 qui liste les champs en cause (docs/api.md). */
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const issues = new Map<string, string>();
  for (const issue of result.error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) issues.set(key, 'unknown');
      continue;
    }
    const field = issue.path.join('.') || 'body';
    if (!issues.has(field)) issues.set(field, issueName(issue, input));
  }
  const details = [...issues].map(([field, issue]) => ({ field, issue }));
  throw new ApiError(400, 'VALIDATION_ERROR', 'Certains champs sont absents ou invalides.', details);
}

function issueName(issue: z.core.$ZodIssue, input: unknown): string {
  if (issue.code === 'custom') return issue.params?.issue;
  if (issue.code === 'invalid_union') return 'invalid_format';
  if (issue.code !== 'invalid_type') return issue.code;
  const value = issue.path.reduce<unknown>((parent, key) => (parent as Record<PropertyKey, unknown> | null)?.[key], input);
  return value === undefined ? 'required' : 'invalid_type';
}
