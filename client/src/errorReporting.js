import { breadcrumbsIntegration, captureException, init } from "@sentry/browser";

const withoutHash = (url) => url?.split("#")[0];

// Links from our emails carry a secret after the #, so that part must never be sent.
export const start = (dsn) =>
  init({
    dsn,
    environment: import.meta.env.MODE,
    // Sentry collects all of these unless told not to. userInfo includes the IP address.
    dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
    integrations: [breadcrumbsIntegration({ history: false, dom: false, console: false })],
    beforeSend(event) {
      if (event.request) event.request.url = withoutHash(event.request.url);
      return event;
    },
  });

// `debugIds` lets Sentry find the source of errors from a worker, which has its own.
export function report(error, { level = "error", tags, debugIds } = {}) {
  if (debugIds) window._sentryDebugIds = { ...debugIds, ...window._sentryDebugIds };
  captureException(error, { level, tags });
}
