/**
 * Pure TypeScript domain error hierarchy.
 * Kept free of framework (NestJS/HTTP/Prisma) dependencies so domain layers
 * can throw rich, typed errors without violating hexagonal boundaries.
 */
export class DomainError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    code = "DOMAIN_ERROR",
    statusCode = 400,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends DomainError {
  constructor(
    message: string,
    code = "VALIDATION_ERROR",
    details?: Record<string, unknown>,
    statusCode: 400 | 422 = 422,
  ) {
    super(message, code, statusCode, details);
  }
}

export class ForbiddenError extends DomainError {
  constructor(
    message = "Access forbidden",
    code = "FORBIDDEN",
    details?: Record<string, unknown>,
  ) {
    super(message, code, 403, details);
  }
}

export class NotFoundError extends DomainError {
  constructor(
    message = "Resource not found",
    code = "NOT_FOUND",
    details?: Record<string, unknown>,
  ) {
    super(message, code, 404, details);
  }
}

export class ConflictError extends DomainError {
  constructor(
    message = "Resource conflict",
    code = "CONFLICT",
    details?: Record<string, unknown>,
  ) {
    super(message, code, 409, details);
  }
}

export class ServiceUnavailableError extends DomainError {
  constructor(
    message = "Service temporarily unavailable",
    code = "SERVICE_UNAVAILABLE",
    details?: Record<string, unknown>,
  ) {
    super(message, code, 503, details);
  }
}
