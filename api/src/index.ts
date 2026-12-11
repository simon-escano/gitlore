import { Hono } from "hono";
import { cors } from "hono/cors";
import { generateRoute } from "./routes/generate";
import { GitloreError } from "./lib/errors";
import type { Bindings } from "./lib/config";

type Env = { Bindings: Bindings };

const app = new Hono<Env>();

// CORS — allow frontend to call the API
app.use("/*", cors({
  origin: "*",
  allowMethods: ["GET", "POST", "OPTIONS"],
  allowHeaders: ["Content-Type"],
}));

// Health check / info endpoint
app.get("/", (c) => {
  const model = c.env.GEMINI_MODEL ?? "gemini-3.6-flash";
  return c.json({
    name: "gitlore",
    version: "1.1.0",
    status: "running",
    model,
    provider: "gemini",
    runtime: "cloudflare-workers",
    // Which secrets are present (never their values), so a broken deploy is easy to spot.
    configured: {
      gemini_api_key: Boolean(c.env.GEMINI_API_KEY),
      github_pat: Boolean(c.env.GITHUB_PAT),
    },
  });
});

// Mount API routes
app.route("/api", generateRoute);

// Global error handler
app.onError((err, c) => {
  if (err instanceof GitloreError) {
    return c.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      },
      err.status as 400 | 404 | 403 | 422 | 502 | 503
    );
  }

  console.error("Unhandled error:", err);
  return c.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: err.message || "An unexpected error occurred",
      },
    },
    500
  );
});

export default app;
