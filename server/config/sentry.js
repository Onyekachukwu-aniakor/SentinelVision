import * as Sentry from "@sentry/node";
import { DrizzleQueryError } from "drizzle-orm";
import { env } from "./env.js";

// Without SENTRY_DSN, errors only go to the log.
if (env.SENTRY_DSN) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    // Sentry collects all of these unless told not to.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    beforeSend(event) {
      // The rest of a request can hold passwords and cookies.
      if (event.request) event.request = { method: event.request.method, url: event.request.url };
      return event;
    },
    // Errors only, no performance tracing.
    skipOpenTelemetrySetup: true,
  });
}

export async function reportError(error) {
  // Drizzle puts the query's values in its message, and those can be emails or password hashes.
  const safe = error instanceof DrizzleQueryError ? error.cause : error;
  console.error(safe);
  if (!env.SENTRY_DSN) return;

  Sentry.captureException(safe);
  // Awaited, because Vercel may stop work that is still running after the response.
  await Sentry.flush(2000);
}
