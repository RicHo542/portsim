import { Hono } from "hono";
import path from "node:path";

const API_URL = (process.env.API_URL ?? "http://localhost:8080").replace(/\/$/, "");
const DIST = path.resolve(import.meta.dir, "../dist/client");
const INDEX = path.join(DIST, "index.html");

const app = new Hono();

app.get("/health", (c) => c.json({ status: "ok" }));

app.all("/api/*", async (c) => {
  const url = new URL(c.req.url);
  const target = API_URL + url.pathname + url.search;
  const headers = new Headers(c.req.raw.headers);
  headers.delete("host");
  headers.delete("connection");
  headers.delete("content-length");

  const method = c.req.method;
  const hasBody = method !== "GET" && method !== "HEAD";
  try {
    const body = hasBody ? await c.req.arrayBuffer() : undefined;
    const upstream = await fetch(target, { method, headers, body, redirect: "manual" });
    const outHeaders = new Headers(upstream.headers);
    // fetch has already decoded the body; let the runtime set framing headers.
    outHeaders.delete("content-encoding");
    outHeaders.delete("content-length");
    outHeaders.delete("transfer-encoding");
    const responseBody = method === "HEAD" || upstream.status === 204 || upstream.status === 304 ? null : upstream.body;
    return new Response(responseBody, { status: upstream.status, headers: outHeaders });
  } catch (err) {
    console.error(`[proxy] ${method} ${url.pathname} failed:`, err);
    return c.json(
      {
        error: {
          code: "upstream_unavailable",
          message: "The Portsim API is not reachable. Wait a moment for it to start, then try again.",
        },
      },
      502,
    );
  }
});

app.get("/assets/*", async (c) => {
  const rel = c.req.path.replace(/^\/assets\//, "");
  if (!rel || rel.includes("..")) return c.text("Not found", 404);
  const file = Bun.file(path.join(DIST, "assets", rel));
  if (!(await file.exists())) return c.text("Not found", 404);
  const headers: Record<string, string> = { "cache-control": "public, max-age=31536000, immutable" };
  if (rel.endsWith(".js")) headers["content-type"] = "text/javascript; charset=utf-8";
  if (rel.endsWith(".css")) headers["content-type"] = "text/css; charset=utf-8";
  if (rel.endsWith(".map")) headers["content-type"] = "application/json";
  return new Response(file, { headers });
});

app.get("*", async (c) => {
  const file = Bun.file(INDEX);
  if (await file.exists()) {
    return new Response(file, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
    });
  }
  return c.text("Portsim web assets are not built yet. Run `bun run build` in apps/web.", 503);
});

export default {
  port: Number(process.env.PORT ?? 3000),
  // "Refresh all data" can take longer than Bun's default 10s idle timeout
  // while issuer full-holdings files are downloaded.
  idleTimeout: 240,
  fetch: app.fetch,
};
