#!/usr/bin/env node
// Copied into a fresh directory per test. Record only client traffic.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const file = (name) => new URL(name, import.meta.url);
const { mode, version, agent } = JSON.parse(readFileSync(file("scenario.json"), "utf8"));
if (process.argv[2] === "--version") {
  console.log(`codex-cli ${version}`);
  process.exit(0);
}
if (process.argv[2] !== "app-server") process.exit(2);
writeFileSync(file("pid"), String(process.pid));
const threadId = "thread-1";
const turnId = "turn-1";
const thread = { id: threadId, ephemeral: true, environments: [] };
const start = { thread, model: "test-model", isolatedDynamicTools: true, instructionSources: [] };
const send = (rpc) => console.log(JSON.stringify(rpc));
const notify = (method, params) => send({ method, params });
function call(id, tool, args = {}, overrides = {}) {
  send({
    id,
    method: "item/tool/call",
    params: {
      threadId,
      turnId,
      tool,
      arguments: args,
      namespace: null,
      callId: String(id),
      ...overrides,
    },
  });
}
function end(status = "completed") {
  notify("turn/completed", { threadId, turn: { id: turnId, status } });
}

for await (const line of createInterface({ input: process.stdin })) {
  appendFileSync(file("traffic"), `${line}\n`);
  const { id, method } = JSON.parse(line);
  const reply = (result) => send({ id, result });
  if (method === "initialize") reply({});
  if (method === "account/read") reply({ account: mode === "auth" ? null : { type: "chatgpt" } });
  if (method === "thread/start") {
    if (mode === "exit") process.exit(3);
    notify("thread/started", { thread: { id: mode === "foreign-thread" ? "other" : threadId } });
    if (mode === "early") call(0, "get_pr_diff");
    if (mode === "no-flag") delete start.isolatedDynamicTools;
    if (mode === "false-flag") start.isolatedDynamicTools = false;
    if (mode === "persistent") thread.ephemeral = false;
    if (mode === "environment") thread.environments.push({});
    if (mode === "sources") start.instructionSources.push("/tmp/AGENTS.md");
    if (mode === "no-sources") delete start.instructionSources;
    if (mode === "no-environments") delete thread.environments;
    if (mode === "no-ephemeral") delete thread.ephemeral;
    reply(start);
  }
  if (method === "turn/start") {
    notify("turn/started", { threadId, turn: { id: mode === "foreign-turn" ? "other" : turnId } });
    if (mode === "before-turn") call(0, "get_pr_diff");
    reply({ turn: { id: turnId, status: "inProgress" } });
    switch (mode) {
      case "hang":
        process.on("SIGTERM", () => {});
        setInterval(() => {}, 1000);
        break;
      case "wrong-thread":
        call(0, "get_pr_diff", {}, { threadId: "other" });
        break;
      case "wrong-turn":
        call(0, "get_pr_diff", {}, { turnId: "other" });
        break;
      case "wrong-item":
        notify("item/started", { threadId: "other", turnId, item: { type: "agentMessage" } });
        break;
      case "wrong-event":
        notify("turn/completed", { threadId, turn: { id: "other", status: "completed" } });
        break;
      case "unknown":
        call(0, "shell");
        break;
      case "approval":
        send({
          id: 0,
          method: "item/commandExecution/requestApproval",
          params: { threadId, turnId },
        });
        break;
      case "namespaced":
        call(0, "get_pr_diff", {}, { namespace: "other" });
        break;
      case "nothing":
        end();
        break;
      case "interrupted":
        end("interrupted");
        break;
      case "pong":
      case "wrong-answer":
        notify("item/completed", { threadId, turnId, item: { type: "agentMessage", text: mode } });
        end();
        break;
      case "reroute":
        notify("model/rerouted", { threadId, turnId, toModel: "new-model" });
        call(5, "submit_review", agent);
        break;
      case "review":
      case "late-exit":
        call(1, "get_pr_diff");
        break;
      default:
        end();
    }
  }
  if (!method && id === 1) call(2, "read_file", { path: "src/retry.ts" });
  if (!method && id === 2) call(3, "read_file", { path: "not-in-pr" });
  if (!method && id === 3) {
    const wrong = structuredClone(agent);
    wrong.chapters[1].files[0].hunks[0] = { old_start: 9999, new_start: 9999 };
    call(4, "submit_review", wrong);
  }
  if (!method && id === 4) call(5, "submit_review", agent);
  if (!method && id === 5) {
    if (mode === "late-exit") process.exit(3);
    end();
  }
}
