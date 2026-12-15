import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

/** Erreur prévue par le contrat d'API (docs/api.md). Son message est renvoyé au client. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Traduit toute erreur en réponse au format unique { error: { code, message, details? } }. */
export function handleError(error: FastifyError | ApiError, request: FastifyRequest, reply: FastifyReply) {
  const { status, code, message, details } = toApiError(error);
  // Une ApiError est prévue : la route qui la lève journalise sa cause si besoin
  if (status >= 500 && !(error instanceof ApiError)) request.log.error({ err: error }, 'échec de la requête');
  return reply.status(status).send({ error: { code, message, details } });
}

function toApiError(error: FastifyError | ApiError): ApiError {
  if (error instanceof ApiError) return error;
  // Erreurs levées par Fastify avant d'atteindre la route (corps illisible, trop long…)
  if (error.statusCode === 413) {
    return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Le contenu envoyé est trop volumineux.');
  }
  if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
    return new ApiError(400, 'VALIDATION_ERROR', 'La requête est mal formée : du JSON valide est attendu.');
  }
  return new ApiError(500, 'INTERNAL_ERROR', 'Une erreur inattendue est survenue.');
}

/**
 * Forme d'une erreur dans les journaux. Les champs sont choisis un par un : PostgreSQL recopie
 * la ligne refusée dans « detail », donc potentiellement le contenu d'une page.
 */
export function serializeError(error: FastifyError & { constraint?: string; table?: string }) {
  return {
    type: error.name,
    message: error.message,
    stack: error.stack ?? '',
    code: error.code,
    table: error.table,
    constraint: error.constraint,
  };
}
