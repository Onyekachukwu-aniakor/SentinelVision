import { z } from "zod";

const idSchema = z.uuid();

// The checked values go in `req.valid`, because Express 5 does not allow changing `req.query`.
export const validate = (schema, source = "body") =>
  function validateRequest(req, res, next) {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const [issue] = result.error.issues;
      return res.status(400).json({ message: issue.message, field: issue.path.join(".") });
    }
    req.valid = result.data;
    next();
  };

// For router.param: an ID that is not a UUID cannot belong to any record.
export function validateId(req, res, next, id) {
  if (!idSchema.safeParse(id).success) return res.status(404).json({ message: "Not found" });
  next();
}
