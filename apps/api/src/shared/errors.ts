/**
 * Erreurs métier typées. Le gestionnaire global les traduit en réponses HTTP au format ApiError ;
 * les services n'ont donc jamais à connaître HTTP.
 */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentification requise.') {
    super(401, 'UNAUTHORIZED', message)
  }
}

export class InvalidCredentialsError extends AppError {
  constructor() {
    // Message volontairement identique que l'e-mail existe ou non (pas d'énumération de comptes).
    super(401, 'INVALID_CREDENTIALS', 'Identifiants invalides.')
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Action non autorisée.') {
    super(403, 'FORBIDDEN', message)
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, 'CONFLICT', message)
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Ressource introuvable.') {
    super(404, 'NOT_FOUND', message)
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details)
  }
}
