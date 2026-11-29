import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { mountTaskXvsMcp } from "./taskxvsMcp.js";

function makePool() {
  const calls = [];
  return {
    calls,
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes("FROM businesses WHERE")) {
        return { rows: [{ id: "eec2971f-05a0-463d-b4b5-ebaa3c65ab58", name: "Shakil demo" }], rowCount: 1 };
      }
      if (sql.includes("INSERT INTO businesses")) {
        return { rows: [{ id: "eec2971f-05a0-463d-b4b5-ebaa3c65ab58", name: values[0], website_url: values[1], archived: false }], rowCount: 1 };
      }
      if (sql.includes("INSERT INTO tasks")) {
        return { rows: [{ id: "0bd816e4-58f8-4958-af27-6e301224b518", business_id: values[0], title: values[2], status: "todo", priority: values[5] }], rowCount: 1 };
      }
      if (sql.includes("SELECT id,business_id,status FROM tasks")) {
        return { rows: [{ id: "0bd816e4-58f8-4958-af27-6e301224b518", business_id: "eec2971f-05a0-463d-b4b5-ebaa3c65ab58", status: "todo" }], rowCount: 1 };
      }
      if (sql.includes("UPDATE tasks SET status")) {
        assert.equal(values.length, 3, "status update must bind task ID, status, and completion note");
        return { rows: [{ id: "0bd816e4-58f8-4958-af27-6e301224b518", business_id: "eec2971f-05a0-463d-b4b5-ebaa3c65ab58", title: "MCP integration protocol test", status: values[1], completion_note: values[2] || null, priority: "normal" }], rowCount: 1 };
      }
      if (sql.includes("SELECT t.id")) return { rows: [], rowCount: 0 };
      throw new Error("Unexpected SQL in MCP test: " + sql);
    }
  };
}

test("TaskXVS MCP rejects requests without a valid bearer token", async () => {
  const previous = process.env.TASKXVS_MCP_TOKEN_SHA256;
  process.env.TASKXVS_MCP_TOKEN_SHA256 = crypto.createHash("sha256").update("test-secret").digest("hex");
  const app = express();
  app.use(express.json());
  mountTaskXvsMcp(app, { pool: makePool(), recordSystemActivity: async () => {} });
  const http = app.listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${http.address().port}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } } })
    });
    assert.equal(response.status, 401);
  } finally {
    await new Promise(resolve => http.close(resolve));
    if (previous === undefined) delete process.env.TASKXVS_MCP_TOKEN_SHA256;
    else process.env.TASKXVS_MCP_TOKEN_SHA256 = previous;
  }
});

test("TaskXVS MCP stays disabled in production until OAuth is implemented", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousHash = process.env.TASKXVS_MCP_TOKEN_SHA256;
  process.env.NODE_ENV = "production";
  process.env.TASKXVS_MCP_TOKEN_SHA256 = crypto.createHash("sha256").update("test-secret").digest("hex");
  const app = express();
  app.use(express.json());
  mountTaskXvsMcp(app, { pool: makePool(), recordSystemActivity: async () => {} });
  const http = app.listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${http.address().port}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer test-secret" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } } })
    });
    assert.equal(response.status, 503);
  } finally {
    await new Promise(resolve => http.close(resolve));
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousHash === undefined) delete process.env.TASKXVS_MCP_TOKEN_SHA256;
    else process.env.TASKXVS_MCP_TOKEN_SHA256 = previousHash;
  }
});

test("TaskXVS MCP exposes business and task tools over Streamable HTTP", async () => {
  const previous = process.env.TASKXVS_MCP_TOKEN_SHA256;
  process.env.TASKXVS_MCP_TOKEN_SHA256 = crypto.createHash("sha256").update("test-secret").digest("hex");
  const pool = makePool();
  const activity = [];
  const app = express();
  app.use(express.json());
  mountTaskXvsMcp(app, { pool, recordSystemActivity: async event => activity.push(event) });
  const http = app.listen(0);
  const client = new Client({ name: "taskxvs-test-client", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${http.address().port}/mcp`), {
    requestInit: { headers: { authorization: "Bearer test-secret" } }
  });
  try {
    await client.connect(transport);
    const listed = await client.listTools();
    const names = listed.tools.map(tool => tool.name);
    assert.ok(names.includes("taskxvs_list_businesses"));
    assert.ok(names.includes("taskxvs_create_task"));
    assert.ok(names.includes("taskxvs_set_task_status"));

    const businesses = await client.callTool({ name: "taskxvs_list_businesses", arguments: {} });
    assert.match(businesses.content[0].text, /Shakil demo/);

    const created = await client.callTool({
      name: "taskxvs_create_task",
      arguments: {
        businessId: "eec2971f-05a0-463d-b4b5-ebaa3c65ab58",
        title: "MCP integration protocol test",
        description: "<p>Safe test</p>"
      }
    });
    assert.match(created.content[0].text, /MCP integration protocol test/);
    assert.equal(activity.length, 1);

    const changed = await client.callTool({
      name: "taskxvs_set_task_status",
      arguments: {
        taskId: "0bd816e4-58f8-4958-af27-6e301224b518",
        status: "in_progress",
        confirmStatusChange: true
      }
    });
    assert.match(changed.content[0].text, /in_progress/);
    assert.equal(activity.length, 2);

    const missingCompletionConfirmation = await client.callTool({
      name: "taskxvs_set_task_status",
      arguments: {
        taskId: "0bd816e4-58f8-4958-af27-6e301224b518",
        status: "done",
        confirmStatusChange: true
      }
    });
    assert.equal(missingCompletionConfirmation.isError, true);

    const completed = await client.callTool({
      name: "taskxvs_set_task_status",
      arguments: {
        taskId: "0bd816e4-58f8-4958-af27-6e301224b518",
        status: "done",
        confirmStatusChange: true,
        confirmCompletion: true,
        completionNote: "Verified by MCP test"
      }
    });
    assert.match(completed.content[0].text, /Verified by MCP test/);
    assert.equal(activity.length, 3);
    assert.equal(pool.calls.some(call => /whatsapp_notification_logs|sendBusinessWhatsAppNotification/i.test(call.sql)), false);
  } finally {
    await client.close().catch(() => {});
    await new Promise(resolve => http.close(resolve));
    if (previous === undefined) delete process.env.TASKXVS_MCP_TOKEN_SHA256;
    else process.env.TASKXVS_MCP_TOKEN_SHA256 = previous;
  }
});
