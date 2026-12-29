const dsn = import.meta.env.VITE_SENTRY_DSN;

// Loaded separately, so error reporting never delays the page.
const reporting =
  dsn &&
  import("../errorReporting.js").then((sentry) => {
    sentry.start(dsn);
    return sentry;
  });
if (reporting) reporting.catch(console.error);

// For errors the app handles itself. Anything uncaught is reported without this.
export async function reportError(error, details) {
  try {
    (await reporting)?.report(error, details);
  } catch (failure) {
    console.error(failure);
  }
}
