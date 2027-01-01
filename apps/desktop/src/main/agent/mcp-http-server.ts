/**
 * Ephemeral per-run loopback Streamable HTTP MCP server for the three shared
 * review tools (`get_pr_diff`, `read_file`, `submit_review`).
 *
 * Security hardening:
 * - Binds strictly to `127.0.0.1:0` (OS-assigned ephemeral loopback port).
 * - Rejects non-loopback `Host` headers (DNS rebinding protection).
 * - Rejects any `Origin` header (blocks cross-origin browser requests).
 * - Requires a per-run 256-bit random bearer token (timing-safe comparison).
 * - Bounds request body size (both `Content-Length` and streamed bytes).
 * - Always closes transports, active sockets, and the HTTP listener on `close()`.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { ReviewTool } from "./review-tools.ts";

export const MCP_SERVER_NAME = "review-buddy";
export const MCP_PATH = "/mcp";
/** Default maximum JSON-RPC request payload size (2 MiB). */
export const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024;

export interface LoopbackMcpOptions {
  maxBodyBytes?: number;
  serverVersion?: string;
  /** When true, `tools/call` is refused until `enableToolCalls()` is called. */
  deferToolCalls?: boolean;
}

export interface LoopbackMcpServer {
  readonly url: string;
  readonly port: number;
  readonly token: string;
  enableToolCalls(): void;
  close(): Promise<void>;
}

function writeJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): void {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function hasValidBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader) return false;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) return false;
  const provided = Buffer.from(match[1]!, "utf8");
  const expected = Buffer.from(expectedToken, "utf8");
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

class PayloadTooLargeError extends Error {}
class InvalidBodyError extends Error {}

async function readBoundedJsonBody(req: IncomingMessage, maxBodyBytes: number): Promise<unknown> {
  const lengthHeader = req.headers["content-length"];
  if (lengthHeader !== undefined) {
    const declared = Number(lengthHeader);
    if (!Number.isInteger(declared) || declared < 0) {
      throw new InvalidBodyError("Invalid Content-Length header.");
    }
    if (declared > maxBodyBytes) {
      throw new PayloadTooLargeError(`Request payload exceeds ${maxBodyBytes} bytes.`);
    }
  }

  const text = await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
      total += buf.length;
      if (total > maxBodyBytes) {
        settled = true;
        chunks.length = 0;
        reject(new PayloadTooLargeError(`Request payload exceeds ${maxBodyBytes} bytes.`));
        return;
      }
      chunks.push(buf);
    });
    req.once("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.once("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new InvalidBodyError("Invalid JSON request body.");
  }
}

function createMcpServer(
  tools: readonly ReviewTool[],
  version: string,
  areToolCallsEnabled: () => boolean,
): Server {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const server = new Server({ name: MCP_SERVER_NAME, version }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(({ name, description, inputJsonSchema }) => ({
      name,
      description,
      inputSchema: inputJsonSchema,
      annotations: { readOnlyHint: name !== "submit_review" },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    if (!areToolCallsEnabled()) {
      return {
        content: [
          {
            type: "text",
            text: "Review tools are locked until session isolation is confirmed.",
          },
        ],
        isError: true,
      };
    }
    const tool = byName.get(req.params.name);
    if (!tool) {
      return {
        content: [{ type: "text", text: `Unknown tool: ${req.params.name}` }],
        isError: true,
      };
    }
    const { text, isError } = await tool.execute(req.params.arguments ?? {});
    return {
      content: [{ type: "text", text }],
      ...(isError ? { isError: true } : {}),
    };
  });

  return server;
}

export async function startLoopbackMcpServer(
  tools: readonly ReviewTool[],
  options: LoopbackMcpOptions = {},
): Promise<LoopbackMcpServer> {
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const serverVersion = options.serverVersion ?? "1.0.0";
  const token = randomBytes(32).toString("hex");
  const active = new Set<{ close(): Promise<void> }>();
  let port = 0;
  let closed = false;
  let toolCallsEnabled = options.deferToolCalls !== true;

  const httpServer = createServer(async (req, res) => {
    try {
      // 1. DNS rebinding protection: only allow exact loopback Host header.
      if (req.headers.host !== `127.0.0.1:${port}`) {
        writeJson(res, 403, { error: "Forbidden: invalid Host header." });
        return;
      }

      // 2. Reject any browser Origin header (local CLI clients never send Origin).
      if (req.headers.origin !== undefined) {
        writeJson(res, 403, { error: "Forbidden: Origin header is not allowed." });
        return;
      }

      // 3. Require per-run random bearer token.
      if (!hasValidBearerToken(req.headers.authorization, token)) {
        writeJson(
          res,
          401,
          { error: "Unauthorized: valid Bearer token required." },
          { "www-authenticate": 'Bearer realm="review-buddy-mcp"' },
        );
        return;
      }

      // 4. Restrict to the single `/mcp` endpoint and POST JSON-RPC requests.
      const pathname = new URL(req.url ?? "/", `http://127.0.0.1:${port}`).pathname;
      if (pathname !== MCP_PATH) {
        writeJson(res, 404, { error: "Not found." });
        return;
      }
      if (req.method !== "POST") {
        writeJson(
          res,
          405,
          { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null },
          { allow: "POST" },
        );
        return;
      }

      // 5. Read and bound JSON request payload before handing off to MCP SDK.
      let parsedBody: unknown;
      try {
        parsedBody = await readBoundedJsonBody(req, maxBodyBytes);
      } catch (e) {
        if (e instanceof PayloadTooLargeError) {
          writeJson(res, 413, {
            jsonrpc: "2.0",
            error: { code: -32000, message: e.message },
            id: null,
          });
          req.resume();
          return;
        }
        writeJson(res, 400, {
          jsonrpc: "2.0",
          error: { code: -32700, message: e instanceof Error ? e.message : "Parse error" },
          id: null,
        });
        return;
      }

      if (closed) {
        writeJson(res, 503, { error: "Server is shutting down." });
        return;
      }

      // 6. Stateless per-request MCP Server + Streamable HTTP transport.
      const mcpServer = createMcpServer(tools, serverVersion, () => toolCallsEnabled);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      const handle = {
        async close() {
          active.delete(handle);
          await Promise.allSettled([transport.close(), mcpServer.close()]);
        },
      };
      active.add(handle);
      res.once("close", () => {
        void handle.close();
      });

      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, parsedBody);
    } catch (e) {
      writeJson(res, 500, {
        jsonrpc: "2.0",
        error: { code: -32603, message: e instanceof Error ? e.message : "Internal server error" },
        id: null,
      });
    }
  });

  httpServer.headersTimeout = 10_000;
  httpServer.requestTimeout = 30_000;

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(0, "127.0.0.1", () => {
      httpServer.off("error", reject);
      const addr = httpServer.address() as AddressInfo | null;
      if (!addr || typeof addr === "string") {
        reject(new Error("Loopback MCP server failed to bind an IPv4 port."));
        return;
      }
      port = addr.port;
      resolve();
    });
  });

  let closing: Promise<void> | undefined;
  const close = () => {
    closing ??= (async () => {
      closed = true;
      await Promise.allSettled([...active].map((item) => item.close()));
      httpServer.closeAllConnections?.();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    })();
    return closing;
  };

  return {
    url: `http://127.0.0.1:${port}${MCP_PATH}`,
    port,
    token,
    enableToolCalls() {
      toolCallsEnabled = true;
    },
    close,
  };
}
