import { reportError } from "../config/sentry.js";

export function notFound(req, res) {
  res.status(404).json({ message: "Not found" });
}

// Express recognises error middleware by its four parameters.
export async function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const status = error.status ?? 500;
  if (status >= 500) await reportError(error);

  res.status(status).json({
    message: status >= 500 ? "Something went wrong" : error.message,
  });
}
