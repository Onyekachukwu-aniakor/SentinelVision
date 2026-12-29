import express from "express";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorMiddleware.js";
import healthRoutes from "./routes/healthRoutes.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

app.use("/api/health", healthRoutes);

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
