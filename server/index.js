import cookieParser from "cookie-parser";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorMiddleware.js";
import assistantRoutes from "./routes/assistantRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import cameraRoutes from "./routes/cameraRoutes.js";
import cronRoutes from "./routes/cronRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import incidentRoutes from "./routes/incidentRoutes.js";
import recordingRoutes from "./routes/recordingRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import zoneRoutes from "./routes/zoneRoutes.js";

const app = express();

app.disable("x-powered-by");
// Vercel's proxy puts the visitor's address in X-Forwarded-For, and rate limits need it.
app.set("trust proxy", 1);
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use((req, res, next) => {
  // Answers belong to one user, so nothing in between may keep a copy.
  res.set("Cache-Control", "private, no-store");
  next();
});

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/cameras", cameraRoutes);
app.use("/api/zones", zoneRoutes);
app.use("/api/incidents", incidentRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/recordings", recordingRoutes);
app.use("/api/assistant", assistantRoutes);
app.use("/api/cron", cronRoutes);

app.use(notFound);
app.use(errorHandler);

// Vercel imports the app and handles listening itself.
if (!process.env.VERCEL && env.NODE_ENV !== "test") {
  app.listen(env.PORT, (error) => {
    if (error) throw error;
    console.log(`API listening on http://localhost:${env.PORT}`);
  });
}

export default app;
