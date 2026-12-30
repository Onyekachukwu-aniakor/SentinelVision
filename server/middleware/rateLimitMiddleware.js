import { limits } from "../config/rateLimit.js";
import { reportError } from "../config/sentry.js";

export const byIp = (req) => req.ip;
export const byUser = (req) => req.user.id;
export const byUserEmail = (req) => req.user.email;
export const byEveryone = () => "everyone";
export const byEmail = (req) => req.valid.email;

export const rateLimit = (name, identify) =>
  async function checkRateLimit(req, res, next) {
    let result;
    try {
      result = await limits[name].limit(identify(req));
    } catch (error) {
      // The app stays usable when Redis is down.
      await reportError(error);
      return next();
    }
    if (result.success) return next();

    const seconds = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
    res
      .status(429)
      .set("Retry-After", String(seconds))
      .json({ message: "Too many requests. Please wait a moment and try again." });
  };
