export class AppError extends Error {
  constructor(code, message, statusCode = 500, fields = null) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.fields = fields;
  }
}

export class AuthError extends AppError {
  constructor(message = 'Authentication required') {
    super('UNAUTHENTICATED', message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied') {
    super('FORBIDDEN', message, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(resource = 'Resource') {
    super('NOT_FOUND', `${resource} not found`, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super('CONFLICT', message, 409);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', fields = null) {
    super('VALIDATION', message, 422, fields);
  }
}

export class BusinessRuleError extends AppError {
  constructor(message) {
    super('BUSINESS_RULE', message, 422);
  }
}

export function isAppError(err) {
  return err instanceof AppError;
}
