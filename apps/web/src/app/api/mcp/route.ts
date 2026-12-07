import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { timingSafeBearerMatches } from "@/lib/timing-safe-bearer";
import { isLocalHost } from "@/lib/desktop-host";

// Round-B security fix (subagent_01 gap 10): bearer auth + scoped CORS.
let mcpSecretWarned = false;

// spec 040: exported for unit tests — behavior unchanged.
export function getAllowedOrigin(request: Request): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/$/, "");
  // Same-origin echo: only reflect an Origin whose host matches the request.
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host === new URL(request.url).host) return origin;
    } catch {
      // ignore malformed origin header
    }
  }
  return new URL(request.url).origin;
}

function isLoopbackBound(request: Request): boolean {
  const host =
    request.headers.get("host") ?? new URL(request.url).host;
  return isLocalHost(host);
}

// spec 040: exported for unit tests — behavior unchanged.
export function isAuthorized(request: Request): boolean {
  const secret = process.env.VERCEL_MCP_BYPASS_SECRET;
  // Production gate (fail-closed): missing secret in production = unauthorized.
  if (!secret && process.env.NODE_ENV === "production") {
    if (!mcpSecretWarned) {
      mcpSecretWarned = true;
      logger.error(
        "[api/mcp] VERCEL_MCP_BYPASS_SECRET is not set in production; /api/mcp is closed until configured. " +
          "Set it in the Vercel project env to enable.",
      );
    }
    return false;
  }
  // Secret-less access is open ONLY when the server is loopback bound — the
  // desktop spawn (MASARX_DESKTOP_LOOPBACK=1) or a request whose Host header
  // resolves to a loopback address (next dev on localhost). A non-production
  // deployment on a public host without a secret is now CLOSED (was: open on
  // NODE_ENV alone) — the DNS-rebinding/probing surface of the audit finding.
  if (!secret) {
    const loopbackBound =
      process.env.MASARX_DESKTOP_LOOPBACK === "1" || isLoopbackBound(request);
    if (!loopbackBound) {
      if (!mcpSecretWarned) {
        mcpSecretWarned = true;
        logger.error(
          "[api/mcp] VERCEL_MCP_BYPASS_SECRET is not set and the server is not loopback bound; /api/mcp is closed.",
        );
      }
      return false;
    }
    if (!mcpSecretWarned) {
      mcpSecretWarned = true;
      logger.warn(
        "[api/mcp] VERCEL_MCP_BYPASS_SECRET is not set; /api/mcp is unauthenticated (loopback-bound dev/desktop only).",
      );
    }
    return true;
  }
  // Security-hardening audit: plain `===` became a constant-time comparison
  // (see timing-safe-bearer.ts for the fixed-length digest rationale).
  return timingSafeBearerMatches(request.headers.get("authorization"), secret);
}

function unauthorizedResponse(): Response {
  return new Response(JSON.stringify({ error: "Unauthorized" }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });
}

// Per-request wiring (security-hardening audit): the previous module-level
// transport singleton was shared by every GET/POST — concurrent MCP clients
// all held session state on ONE WebStandardStreamableHTTPServerTransport.
// Each request now gets a fresh transport; the tool registry builder keeps
// one canonical registration site.
function createRegisteredMcpServer(): McpServer {
  const server = new McpServer({
    name: "masarx-mcp-server",
    version: "1.0.0",
  });

  // Register a sample tool to verify monitoring
  server.tool(
    "get_project_info",
    "Get information about the Masar X project",
    {
      topic: z.string().describe("The topic to get info about (e.g., tech-stack, version)"),
    },
    async ({ topic }) => {
      if (topic === "tech-stack") {
        return {
          content: [{ type: "text", text: "Next.js 16, Supabase, Tailwind CSS" }],
        };
      }
      return {
        content: [{ type: "text", text: "Masar X — Developer AI Assistant Project" }],
      };
    }
  );

  return server;
}

async function handleMcpRequest(request: Request): Promise<Response> {
  const server = createRegisteredMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: () => crypto.randomUUID(),
  });
  const close = () => {
    transport.close().catch((err: unknown) =>
      logger.error("[api/mcp] transport close failed", err),
    );
  };
  transport.onclose = close;
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    // JSON responses complete their lifecycle inline; SSE streams close via
    // transport.onclose when the stream ends.
    if (!response.headers.get("content-type")?.includes("text/event-stream")) {
      close();
    }
    return response;
  } catch (err: unknown) {
    logger.error("[api/mcp] transport handling failed", err);
    close();
    return unauthorizedResponse();
  }
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  const acceptHeader = request.headers.get("Accept");
  if (acceptHeader && acceptHeader.includes("text/event-stream")) {
    return handleMcpRequest(request);
  }
  return new Response("MCP Server Endpoint (SSE)", { 
    status: 200,
    headers: { "Content-Type": "text/plain" }
  });
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) return unauthorizedResponse();
  return handleMcpRequest(request);
}

export async function OPTIONS(request: Request) {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": getAllowedOrigin(request),
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type, Authorization, MCP-Protocol-Version, MCP-Session-ID",
      "Vary": "Origin",
    },
  });
}
