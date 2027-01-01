export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code, message, details) => new ApiError(400, code, message, details);
export const unauthorized = (code = 'UNAUTHORIZED', message = 'Authentification requise', details) =>
  new ApiError(401, code, message, details);
export const forbidden = (code = 'FORBIDDEN', message = 'Accès refusé') =>
  new ApiError(403, code, message);
export const notFound = (code = 'NOT_FOUND', message = 'Ressource introuvable') =>
  new ApiError(404, code, message);
export const conflict = (code, message, details) => new ApiError(409, code, message, details);
export const tooMany = (code, message, details) => new ApiError(429, code, message, details);
export const locked = (code, message, details) => new ApiError(423, code, message, details);
export const unavailable = (code = 'SERVICE_UNAVAILABLE', message = 'Service indisponible') =>
  new ApiError(503, code, message);
