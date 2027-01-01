import { afterEach, describe, expect, test } from "bun:test";
import { request as httpRequest } from "node:http";
import fixture from "../../fixture/review.json" with { type: "json" };
import { type LoopbackMcpServer, startLoopbackMcpServer } from "./mcp-http-server.ts";
import { createReviewTools } from "./review-tools.ts";

const servers: LoopbackMcpServer[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
});

async function startTestServer(options?: Parameters<typeof startLoopbackMcpServer>[1]) {
  const files: Record<string, string> = fixture.files;
  const tools = createReviewTools({
    label: "octocat/hello-world#42",
    pr: fixture.pr,
    diff: fixture.diff,
    fileContent: async (path, side) => files[`${side}:${path}`] ?? "",
    generatedBy: () => "gemini-test",
  });
  const server = await startLoopbackMcpServer(tools.definitions, options);
  servers.push(server);
  return { server, tools };
}

function rawRequest(options: {
  port: number;
  path?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  chunked?: boolean;
}): Promise<{
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port: options.port,
        path: options.path ?? "/mcp",
        method: options.method ?? "POST",
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    req.on("error", reject);
    if (options.chunked && options.body) {
      req.write(options.body.slice(0, Math.floor(options.body.length / 2)));
      req.end(options.body.slice(Math.floor(options.body.length / 2)));
    } else if (options.body !== undefined) {
      req.end(options.body);
    } else {
      req.end();
    }
  });
}

function mcpHeaders(server: LoopbackMcpServer): Record<string, string> {
  return {
    host: `127.0.0.1:${server.port}`,
    authorization: `Bearer ${server.token}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
}

describe("loopback HTTP MCP server", () => {
  test("binds strictly to 127.0.0.1 on an ephemeral port and serves only the 3 review tools", async () => {
    const { server, tools } = await startTestServer();
    expect(server.url).toBe(`http://127.0.0.1:${server.port}/mcp`);
    expect(server.port).toBeGreaterThan(0);
    expect(server.token).toMatch(/^[a-f0-9]{64}$/);

    const listRes = await rawRequest({
      port: server.port,
      headers: mcpHeaders(server),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(listRes.status).toBe(200);
    const listed = JSON.parse(listRes.body) as { result: { tools: { name: string }[] } };
    expect(listed.result.tools.map((t) => t.name)).toEqual([
      "get_pr_diff",
      "read_file",
      "submit_review",
    ]);

    const diffRes = await rawRequest({
      port: server.port,
      headers: mcpHeaders(server),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_pr_diff", arguments: {} },
      }),
    });
    expect(diffRes.status).toBe(200);
    const diffPayload = JSON.parse(diffRes.body) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    expect(diffPayload.result.isError).toBeUndefined();
    expect(diffPayload.result.content[0]!.text).toContain(fixture.diff);

    const submitRes = await rawRequest({
      port: server.port,
      headers: mcpHeaders(server),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "submit_review", arguments: fixture.agent },
      }),
    });
    expect(submitRes.status).toBe(200);
    expect(tools.latest()?.number).toBe(1);

    const unknownRes = await rawRequest({
      port: server.port,
      headers: mcpHeaders(server),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "run_command", arguments: { command: "id" } },
      }),
    });
    expect(unknownRes.status).toBe(200);
    const unknownPayload = JSON.parse(unknownRes.body) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    expect(unknownPayload.result.isError).toBe(true);
    expect(unknownPayload.result.content[0]!.text).toContain("Unknown tool: run_command");
  });

  test("rejects non-loopback Host headers (DNS rebinding) and any Origin header", async () => {
    const { server } = await startTestServer();
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });

    const badHost = await rawRequest({
      port: server.port,
      headers: { ...mcpHeaders(server), host: "evil.example:80" },
      body,
    });
    expect(badHost.status).toBe(403);

    const localhostHost = await rawRequest({
      port: server.port,
      headers: { ...mcpHeaders(server), host: `localhost:${server.port}` },
      body,
    });
    expect(localhostHost.status).toBe(403);

    const withOrigin = await rawRequest({
      port: server.port,
      headers: { ...mcpHeaders(server), origin: "https://evil.example" },
      body,
    });
    expect(withOrigin.status).toBe(403);

    const withLoopbackOrigin = await rawRequest({
      port: server.port,
      headers: { ...mcpHeaders(server), origin: `http://127.0.0.1:${server.port}` },
      body,
    });
    expect(withLoopbackOrigin.status).toBe(403);
  });

  test("requires the per-run bearer token and restricts path and method", async () => {
    const { server } = await startTestServer();
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });

    const noAuth = await rawRequest({
      port: server.port,
      headers: {
        host: `127.0.0.1:${server.port}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body,
    });
    expect(noAuth.status).toBe(401);
    expect(noAuth.headers["www-authenticate"]).toContain("Bearer");

    const wrongAuth = await rawRequest({
      port: server.port,
      headers: { ...mcpHeaders(server), authorization: "Bearer wrong-token" },
      body,
    });
    expect(wrongAuth.status).toBe(401);

    const badPath = await rawRequest({
      port: server.port,
      path: "/other",
      headers: mcpHeaders(server),
      body,
    });
    expect(badPath.status).toBe(404);

    const getMethod = await rawRequest({
      port: server.port,
      method: "GET",
      headers: mcpHeaders(server),
    });
    expect(getMethod.status).toBe(405);
  });

  test("enforces bounded request payload sizes (Content-Length and streamed chunks) and invalid JSON", async () => {
    const { server } = await startTestServer({ maxBodyBytes: 128 });
    const huge = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: { pad: "x".repeat(300) },
    });

    const withLength = await rawRequest({
      port: server.port,
      headers: { ...mcpHeaders(server), "content-length": String(Buffer.byteLength(huge)) },
      body: huge,
    });
    expect(withLength.status).toBe(413);

    const chunked = await rawRequest({
      port: server.port,
      headers: { ...mcpHeaders(server), "transfer-encoding": "chunked" },
      body: huge,
      chunked: true,
    });
    expect(chunked.status).toBe(413);

    const badJson = await rawRequest({
      port: server.port,
      headers: mcpHeaders(server),
      body: "{not-json",
    });
    expect(badJson.status).toBe(400);
  });

  test("deferToolCalls locks tools/call until enableToolCalls() is called", async () => {
    const { server } = await startTestServer({ deferToolCalls: true });

    const listRes = await rawRequest({
      port: server.port,
      headers: mcpHeaders(server),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(listRes.status).toBe(200);

    const lockedRes = await rawRequest({
      port: server.port,
      headers: mcpHeaders(server),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_pr_diff", arguments: {} },
      }),
    });
    const locked = JSON.parse(lockedRes.body) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    expect(locked.result.isError).toBe(true);
    expect(locked.result.content[0]!.text).toContain("locked");

    server.enableToolCalls();
    const unlockedRes = await rawRequest({
      port: server.port,
      headers: mcpHeaders(server),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "get_pr_diff", arguments: {} },
      }),
    });
    const unlocked = JSON.parse(unlockedRes.body) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    expect(unlocked.result.isError).toBeUndefined();
    expect(unlocked.result.content[0]!.text).toContain(fixture.diff);
  });

  test("close releases the listening socket cleanly and is idempotent", async () => {
    const { server } = await startTestServer();
    const port = server.port;
    await server.close();
    await server.close();

    await expect(
      rawRequest({
        port,
        headers: mcpHeaders(server),
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }),
    ).rejects.toThrow();
  });
});
