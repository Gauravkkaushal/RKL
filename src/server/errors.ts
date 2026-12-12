export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}

/** Also used for another tenant's records, so a caller cannot learn that an id exists. */
export const notFound = (what: string) => new AppError(404, "NOT_FOUND", `${what} not found.`);
export const conflict = (message: string, code = "CONFLICT") => new AppError(409, code, message);
export const forbidden = (message = "You don't have permission to do this.", code = "FORBIDDEN") =>
  new AppError(403, code, message);
