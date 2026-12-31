/**
 * Minimal JSON-RPC 2.0 stdio client for the Agent Client Protocol (`agy acp --stdio`).
 *
 * Manages subprocess lifecycle, line-delimited JSON-RPC framing, incoming
 * `session/update` notifications, incoming `session/request_permission` requests,
 * cancellation, and guaranteed teardown.
 */
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";

const MAX_STDERR_CHARS = 4_000;
const KILL_GRACE_MS = 1_500;

export class AcpRpcError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly data?: unknown,
  ) {
    super(message);
    this.name = "AcpRpcError";
  }
}

export class AcpProcessError extends Error {
  constructor(
    message: string,
    readonly exitCode?: number | null,
    readonly exitSignal?: NodeJS.Signals | null,
  ) {
    super(message);
    this.name = "AcpProcessError";
  }
}

export interface AcpClientOptions {
  binaryPath: string;
  args: string[];
  cwd: string;
  env?: NodeJS.ProcessEnv;
  onNotification?: (method: string, params: Record<string, unknown>) => void;
  onRequest?: (method: string, params: Record<string, unknown>) => Promise<unknown> | unknown;
}

interface PendingRequest {
  resolve(value: unknown): void;
  reject(error: Error): void;
  cleanup?: () => void;
}

export class AcpStdioClient {
  readonly #proc: ChildProcessWithoutNullStreams;
  readonly #pending = new Map<number, PendingRequest>();
  #nextId = 1;
  #stdoutBuffer = "";
  #stderr = "";
  #closed = false;
  #exitError: Error | undefined;
  #exited: Promise<void>;

  constructor(private readonly options: AcpClientOptions) {
    this.#proc = spawn(options.binaryPath, options.args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    this.#proc.stdout.setEncoding("utf8");
    this.#proc.stderr.setEncoding("utf8");

    this.#proc.stdout.on("data", (chunk: string) => this.#onStdout(chunk));
    this.#proc.stderr.on("data", (chunk: string) => {
      this.#stderr = `${this.#stderr}${chunk}`.slice(-MAX_STDERR_CHARS);
    });
    this.#proc.stdin.on("error", () => {
      // Ignore EPIPE when the subprocess exits while a request or cancel is in flight.
    });

    this.#exited = new Promise<void>((resolve) => {
      this.#proc.once("error", (err) => {
        this.#failAll(
          new AcpProcessError(`Failed to start ${options.binaryPath}: ${err.message}`, null, null),
        );
        resolve();
      });
      this.#proc.once("close", (code, signal) => {
        if (!this.#closed) {
          const detail = this.#stderr.trim();
          const why =
            signal !== null
              ? `terminated by signal ${signal}`
              : `exited with code ${code ?? "unknown"}`;
          this.#failAll(
            new AcpProcessError(`ACP process ${why}${detail ? `\n${detail}` : ""}`, code, signal),
          );
        }
        resolve();
      });
    });
  }

  stderr(): string {
    return this.#stderr.trim();
  }

  request<T = Record<string, unknown>>(
    method: string,
    params?: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<T> {
    if (this.#exitError) return Promise.reject(this.#exitError);
    if (this.#closed) return Promise.reject(new AcpProcessError("ACP client is closed."));
    if (signal?.aborted) return Promise.reject(new Error("aborted"));

    const id = this.#nextId++;
    return new Promise<T>((resolve, reject) => {
      const pending: PendingRequest = {
        resolve: resolve as (value: unknown) => void,
        reject,
      };
      if (signal) {
        const onAbort = () => {
          if (this.#pending.delete(id)) {
            reject(new Error("aborted"));
          }
        };
        signal.addEventListener("abort", onAbort, { once: true });
        pending.cleanup = () => signal.removeEventListener("abort", onAbort);
      }
      this.#pending.set(id, pending);
      try {
        this.#write({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
      } catch (e) {
        this.#pending.delete(id);
        pending.cleanup?.();
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  notify(method: string, params?: Record<string, unknown>): void {
    if (this.#closed || this.#exitError) return;
    try {
      this.#write({ jsonrpc: "2.0", method, ...(params ? { params } : {}) });
    } catch {
      // Best-effort notification.
    }
  }

  async close(): Promise<void> {
    if (this.#closed) {
      await this.#exited;
      return;
    }
    this.#closed = true;
    this.#failAll(new AcpProcessError("ACP client closed."));
    try {
      this.#proc.stdin.end();
    } catch {
      // Ignore already-closed stdin.
    }
    if (this.#proc.exitCode === null && this.#proc.signalCode === null) {
      try {
        this.#proc.kill("SIGTERM");
      } catch {
        // Process may already have exited.
      }
      const killTimer = setTimeout(() => {
        if (this.#proc.exitCode === null && this.#proc.signalCode === null) {
          try {
            this.#proc.kill("SIGKILL");
          } catch {
            // Ignore.
          }
        }
      }, KILL_GRACE_MS);
      killTimer.unref();
      try {
        await this.#exited;
      } finally {
        clearTimeout(killTimer);
      }
    } else {
      await this.#exited;
    }
  }

  #write(message: Record<string, unknown>): void {
    this.#proc.stdin.write(`${JSON.stringify(message)}\n`);
  }

  #failAll(error: Error): void {
    this.#exitError ??= error;
    for (const [id, pending] of this.#pending) {
      this.#pending.delete(id);
      pending.cleanup?.();
      pending.reject(error);
    }
  }

  #onStdout(chunk: string): void {
    this.#stdoutBuffer += chunk;
    const lines = this.#stdoutBuffer.split("\n");
    this.#stdoutBuffer = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      let msg: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(line);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        msg = parsed as Record<string, unknown>;
      } catch {
        continue;
      }
      this.#handleMessage(msg);
    }
  }

  #handleMessage(msg: Record<string, unknown>): void {
    const hasId = typeof msg.id === "number" || typeof msg.id === "string";
    const hasMethod = typeof msg.method === "string";

    if (hasId && !hasMethod) {
      const pending = typeof msg.id === "number" ? this.#pending.get(msg.id) : undefined;
      if (!pending) return;
      this.#pending.delete(msg.id as number);
      pending.cleanup?.();
      if (msg.error && typeof msg.error === "object") {
        const err = msg.error as { code?: unknown; message?: unknown; data?: unknown };
        pending.reject(
          new AcpRpcError(
            typeof err.message === "string" ? err.message : "ACP RPC error",
            typeof err.code === "number" ? err.code : -32000,
            err.data,
          ),
        );
      } else {
        pending.resolve(msg.result);
      }
      return;
    }

    if (hasMethod && !hasId) {
      const params = isRecord(msg.params) ? msg.params : {};
      this.options.onNotification?.(msg.method as string, params);
      return;
    }

    if (hasMethod && hasId) {
      const id = msg.id as number | string;
      const method = msg.method as string;
      const params = isRecord(msg.params) ? msg.params : {};
      void this.#handleServerRequest(id, method, params);
    }
  }

  async #handleServerRequest(
    id: number | string,
    method: string,
    params: Record<string, unknown>,
  ): Promise<void> {
    if (!this.options.onRequest) {
      this.#safeWrite({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
      return;
    }
    try {
      const result = await this.options.onRequest(method, params);
      this.#safeWrite({ jsonrpc: "2.0", id, result: result ?? {} });
    } catch (e) {
      const code = e instanceof AcpRpcError ? e.code : -32603;
      const message = e instanceof Error ? e.message : String(e);
      this.#safeWrite({ jsonrpc: "2.0", id, error: { code, message } });
    }
  }

  #safeWrite(message: Record<string, unknown>): void {
    if (this.#closed || this.#exitError) return;
    try {
      this.#write(message);
    } catch {
      // Ignore write failures during shutdown.
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
