const DEFAULT_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];

export function getCorsHeaders(req: Request): Record<string, string> {
  const configured = Deno.env.get("ALLOWED_ORIGIN");
  const allowedOrigins = configured
    ? configured.split(",").map((o) => o.trim()).filter(Boolean)
    : DEFAULT_ORIGINS;

  const requestOrigin = req.headers.get("origin") ?? "";
  const allowOrigin = allowedOrigins.includes(requestOrigin)
    ? requestOrigin
    : allowedOrigins[0] ?? "http://localhost:5173";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-share-token",
    "Vary": "Origin",
  };
}

export function handleCorsPreflight(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: getCorsHeaders(req),
    });
  }
  return null;
}
