// An error that is safe to show to the user.
export class AppError extends Error {
  constructor(status, code, message, fields, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.details = details;
  }
}

export const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Please log in.');
export const forbidden = () =>
  new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.');
export const notFound = (what) => new AppError(404, 'NOT_FOUND', `${what} not found.`);

// Prisma codes for a busy database: no free connection, or a transaction conflict.
export const isBusy = (error) => ['P2024', 'P2028', 'P2034'].includes(error?.code);
export const isUniqueViolation = (error) => error?.code === 'P2002';
