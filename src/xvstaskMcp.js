import crypto from "node:crypto";
import { McpServer } from "@modelcontextprotocol/server";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import { z } from "zod";
import { sanitizeTaskDescription } from "./taskRichText.js";
import { normalizeBusinessWebsiteUrl } from "../businessWebsite.js";
import rateLimit from "express-rate-limit";

const MCP_PATH = "/mcp";
const STATUSES = ["todo", "in_progress", "done"];
const PRIORITIES = ["low", "normal", "high", "urgent"];

function safeTokenMatch(token, expectedHash) {
  if (!token || !expectedHash) return false;
  const supplied = crypto.createHash("sha256").update(token).digest();
  let expected;
  try { expected = Buffer.from(expectedHash, "hex"); } catch { return false; }
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

function toolResult(value) {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

function toolError(message, code = "XVSTASK_ERROR") {
  return { isError: true, content: [{ type: "text", text: JSON.stringify({ error: message, code }) }] };
}

function createXvstaskMcpServer({ pool, recordSystemActivity }) {
  const server = new McpServer({
    name: "xvstask",
    version: "0.1.0",
    instructions: "Manage XVSTASK businesses and tasks. Always identify the target business before creating or changing tasks. MCP writes intentionally suppress email and WhatsApp notifications unless a future, separately authorized notification tool is introduced."
  });

  server.registerTool("xvstask_list_businesses", {
    description: "List active XVSTASK businesses. Returns IDs needed by task tools.",
    inputSchema: { includeArchived: z.boolean().optional().default(false) }
  }, async ({ includeArchived }) => {
    try {
      const result = await pool.query(
        "SELECT id,name,website_url,archived,created_at FROM businesses WHERE ($1::boolean OR archived=false) ORDER BY position,name LIMIT 200",
        [includeArchived]
      );
      return toolResult(result.rows);
    } catch (error) { return toolError("Could not list businesses.", "DATABASE_ERROR"); }
  });

  server.registerTool("xvstask_create_business", {
    description: "Create a business workspace. Does not send notifications.",
    inputSchema: { name: z.string().trim().min(1).max(60), websiteUrl: z.string().trim().max(500).optional() }
  }, async ({ name, websiteUrl }) => {
    try {
      const normalizedWebsite = normalizeBusinessWebsiteUrl(websiteUrl);
      const result = await pool.query(
        "INSERT INTO businesses (name,website_url,position) VALUES ($1,$2,COALESCE((SELECT max(position)+1 FROM businesses),1)) RETURNING id,name,website_url,archived,created_at",
        [name, normalizedWebsite]
      );
      const business = result.rows[0];
      await recordSystemActivity?.({
        event_type: "business_created", entity_type: "business", entity_id: business.id,
        business_id: business.id, title: "Created business " + business.name,
        details: { source: "mcp" }
      });
      return toolResult(business);
    } catch (error) {
      if (error.code === "23505") return toolError("A business with that name already exists.", "CONFLICT");
      return toolError("Could not create the business.", "DATABASE_ERROR");
    }
  });

  server.registerTool("xvstask_list_tasks", {
    description: "List or search tasks, optionally scoped to one business and status.",
    inputSchema: {
      businessId: z.string().uuid().optional(),
      status: z.enum(STATUSES).optional(),
      search: z.string().trim().max(120).optional(),
      limit: z.number().int().min(1).max(100).optional().default(30)
    }
  }, async ({ businessId, status, search, limit }) => {
    try {
      const result = await pool.query(
        `SELECT t.id,t.business_id,b.name AS business_name,t.category_id,c.name AS category_name,
          t.title,t.description,t.notes,t.status,t.priority,t.created_date,t.start_date,t.deadline,
          t.completed_at,t.created_at,t.updated_at
         FROM tasks t JOIN businesses b ON b.id=t.business_id
         LEFT JOIN categories c ON c.id=t.category_id AND c.business_id=t.business_id
         WHERE ($1::uuid IS NULL OR t.business_id=$1)
           AND ($2::text IS NULL OR t.status=$2)
           AND ($3::text IS NULL OR t.title ILIKE '%'||$3||'%' OR t.description ILIKE '%'||$3||'%')
         ORDER BY t.updated_at DESC LIMIT $4`,
        [businessId || null, status || null, search || null, limit]
      );
      return toolResult(result.rows);
    } catch (error) { return toolError("Could not list tasks.", "DATABASE_ERROR"); }
  });

  server.registerTool("xvstask_get_business", {
    description: "Get one business workspace by its ID.",
    inputSchema: { businessId: z.string().uuid() }
  }, async ({ businessId }) => {
    try {
      const result = await pool.query(
        "SELECT id,name,website_url,archived,created_at,updated_at FROM businesses WHERE id=$1",
        [businessId]
      );
      return result.rowCount ? toolResult(result.rows[0]) : toolError("Business not found.", "NOT_FOUND");
    } catch (error) { return toolError("Could not retrieve the business.", "DATABASE_ERROR"); }
  });

  server.registerTool("xvstask_list_categories", {
    description: "List categories for a business.",
    inputSchema: { businessId: z.string().uuid() }
  }, async ({ businessId }) => {
    try {
      const result = await pool.query(
        "SELECT id,business_id,name,icon,color,position FROM categories WHERE business_id=$1 ORDER BY position,lower(name) LIMIT 200",
        [businessId]
      );
      return toolResult(result.rows);
    } catch (error) { return toolError("Could not list categories.", "DATABASE_ERROR"); }
  });

  server.registerTool("xvstask_get_task", {
    description: "Get a single task by its ID, including business and category context.",
    inputSchema: { taskId: z.string().uuid() }
  }, async ({ taskId }) => {
    try {
      const result = await pool.query(
        `SELECT t.id,t.business_id,b.name AS business_name,t.category_id,c.name AS category_name,
          t.title,t.description,t.notes,t.status,t.priority,t.created_date,t.start_date,t.deadline,
          t.completed_at,t.completion_note,t.created_at,t.updated_at
         FROM tasks t JOIN businesses b ON b.id=t.business_id
         LEFT JOIN categories c ON c.id=t.category_id AND c.business_id=t.business_id
         WHERE t.id=$1`,
        [taskId]
      );
      return result.rowCount ? toolResult(result.rows[0]) : toolError("Task not found.", "NOT_FOUND");
    } catch (error) { return toolError("Could not retrieve the task.", "DATABASE_ERROR"); }
  });

  server.registerTool("xvstask_create_task", {
    description: "Create a task in an existing business. Does not send email or WhatsApp notifications. Use xvstask_list_businesses first if the business ID is unknown.",
    inputSchema: {
      businessId: z.string().uuid(),
      title: z.string().trim().min(1).max(200),
      description: z.string().max(12000).optional().default(""),
      notes: z.string().max(5000).optional().default(""),
      categoryId: z.string().uuid().nullable().optional(),
      priority: z.enum(PRIORITIES).optional().default("normal"),
      deadline: z.string().date().nullable().optional(),
      startDate: z.string().date().nullable().optional()
    }
  }, async (input) => {
    try {
      if (input.startDate && input.deadline && input.deadline < input.startDate) {
        return toolError("Deadline cannot be before the start date.", "VALIDATION_ERROR");
      }
      const business = await pool.query("SELECT id FROM businesses WHERE id=$1 AND archived=false", [input.businessId]);
      if (!business.rowCount) return toolError("Business not found or archived.", "NOT_FOUND");
      const result = await pool.query(
        `INSERT INTO tasks (business_id,category_id,title,description,notes,status,priority,created_date,start_date,deadline)
         VALUES ($1,$2,$3,$4,$5,'todo',$6,(now() AT TIME ZONE 'Asia/Dhaka')::date,$7,$8)
         RETURNING id,business_id,category_id,title,description,notes,status,priority,created_date,start_date,deadline,created_at,updated_at`,
        [input.businessId,input.categoryId || null,input.title,sanitizeTaskDescription(input.description),input.notes,input.priority,input.startDate || null,input.deadline || null]
      );
      const task = result.rows[0];
      await recordSystemActivity?.({
        event_type: "task_created", entity_type: "task", entity_id: task.id,
        business_id: task.business_id, title: "Added task " + task.title,
        details: { source: "mcp", status: task.status, priority: task.priority }
      });
      return toolResult(task);
    } catch (error) {
      if (error.code === "23503") return toolError("The selected category does not belong to this business.", "VALIDATION_ERROR");
      return toolError("Could not create the task.", "DATABASE_ERROR");
    }
  });

  server.registerTool("xvstask_update_task", {
    description: "Update task details without changing its status. Status changes must use xvstask_set_task_status.",
    inputSchema: {
      taskId: z.string().uuid(),
      title: z.string().trim().min(1).max(200).optional(),
      description: z.string().max(12000).optional(),
      notes: z.string().max(5000).optional(),
      priority: z.enum(PRIORITIES).optional(),
      deadline: z.string().date().nullable().optional(),
      startDate: z.string().date().nullable().optional(),
      categoryId: z.string().uuid().nullable().optional()
    }
  }, async ({ taskId, ...patch }) => {
    const fields = [];
    const values = [taskId];
    const add = (column, value) => { values.push(value); fields.push(column + "=$" + values.length); };
    if (patch.title !== undefined) add("title", patch.title);
    if (patch.description !== undefined) add("description", sanitizeTaskDescription(patch.description));
    if (patch.notes !== undefined) add("notes", patch.notes);
    if (patch.priority !== undefined) add("priority", patch.priority);
    if (patch.deadline !== undefined) add("deadline", patch.deadline);
    if (patch.startDate !== undefined) add("start_date", patch.startDate);
    if (patch.categoryId !== undefined) add("category_id", patch.categoryId);
    if (!fields.length) return toolError("Provide at least one field to update.", "VALIDATION_ERROR");
    try {
      const current = await pool.query("SELECT business_id,start_date,deadline FROM tasks WHERE id=$1", [taskId]);
      if (!current.rowCount) return toolError("Task not found.", "NOT_FOUND");
      const nextStart = patch.startDate === undefined ? current.rows[0].start_date : patch.startDate;
      const nextDeadline = patch.deadline === undefined ? current.rows[0].deadline : patch.deadline;
      if (nextStart && nextDeadline && String(nextDeadline) < String(nextStart)) return toolError("Deadline cannot be before the start date.", "VALIDATION_ERROR");
      const result = await pool.query(
        "UPDATE tasks SET " + fields.join(",") + " WHERE id=$1 RETURNING id,business_id,category_id,title,description,notes,status,priority,created_date,start_date,deadline,completed_at,created_at,updated_at",
        values
      );
      await recordSystemActivity?.({
        event_type: "task_updated", entity_type: "task", entity_id: taskId,
        business_id: result.rows[0].business_id, title: "Updated task " + result.rows[0].title,
        details: { source: "mcp", fields: Object.keys(patch) }
      });
      return toolResult(result.rows[0]);
    } catch (error) { return toolError("Could not update the task.", "DATABASE_ERROR"); }
  });

  server.registerTool("xvstask_set_task_status", {
    description: "Change a task status. Requires explicit confirmation; completing a task requires confirmCompletion=true. No client notifications are sent.",
    inputSchema: {
      taskId: z.string().uuid(),
      status: z.enum(STATUSES),
      confirmStatusChange: z.literal(true),
      confirmCompletion: z.boolean().optional().default(false),
      completionNote: z.string().max(3000).optional().default("")
    }
  }, async ({ taskId, status, confirmCompletion, completionNote }) => {
    if (status === "done" && !confirmCompletion) return toolError("Marking a task done requires confirmCompletion=true.", "CONFIRMATION_REQUIRED");
    try {
      const current = await pool.query("SELECT id,business_id,status FROM tasks WHERE id=$1", [taskId]);
      if (!current.rowCount) return toolError("Task not found.", "NOT_FOUND");
      const result = await pool.query(
        `UPDATE tasks SET status=$2,
          completed_at=CASE WHEN $2='done' THEN COALESCE(completed_at,now()) ELSE NULL END,
          completion_note=CASE WHEN $2='done' THEN NULLIF($3,'') ELSE NULL END,
          delayed_notified_at=CASE WHEN $2='done' THEN NULL ELSE delayed_notified_at END
         WHERE id=$1 RETURNING id,business_id,title,status,priority,deadline,completed_at,completion_note,updated_at`,
        [taskId,status,completionNote]
      );
      await recordSystemActivity?.({
        event_type: "task_status_changed", entity_type: "task", entity_id: taskId,
        business_id: result.rows[0].business_id, title: "Changed " + result.rows[0].title + " to " + status,
        details: { source: "mcp", from: current.rows[0].status, to: status }
      });
      return toolResult(result.rows[0]);
    } catch (error) { return toolError("Could not change task status.", "DATABASE_ERROR"); }
  });

  return server;
}

export function mountXvstaskMcp(app, dependencies) {
  const mcpLimiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });
  app.all(MCP_PATH, mcpLimiter, async (req, res, next) => {
    // Static bearer tokens are only a development protocol-test gate.
    // Production remains fail-closed until OAuth 2.1 is implemented and enabled.
    if (process.env.NODE_ENV === "production") {
      return res.status(503).json({ error: "XVSTASK MCP OAuth authorization is not configured." });
    }
    const expectedHash = process.env.XVSTASK_MCP_TOKEN_SHA256 || "";
    const authorization = String(req.get("authorization") || "");
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!safeTokenMatch(match?.[1] || "", expectedHash)) {
      return res.status(401).set("WWW-Authenticate", "Bearer").json({ error: "MCP authentication required." });
    }
    try {
      const server = createXvstaskMcpServer(dependencies);
      const transport = new NodeStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true
      });
      await server.connect(transport);
      res.on("close", () => { void transport.close().catch(() => {}); });
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      if (!res.headersSent) return res.status(500).json({ error: "MCP request failed." });
      next(error);
    }
  });
}
