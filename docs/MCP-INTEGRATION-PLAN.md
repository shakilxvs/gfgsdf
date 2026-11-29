# TaskXVS MCP Integration

## Goal

Expose TaskXVS capabilities to ChatGPT through a real, authenticated Model Context Protocol (MCP) server so the owner can manage the workspace using natural language and voice.

## Current application boundaries

- The application is an Express 4 / Node.js ESM service backed by PostgreSQL (Neon).
- The existing owner/member authentication is cookie-based and is not suitable as an MCP bearer credential.
- Business and task authorization is enforced by the existing `requireBusinessAccess` helper.
- Business creation writes an activity event after the response.
- Task creation sends business email and WhatsApp notifications and records activity.
- Task status changes and task deletion can also send WhatsApp notifications.
- MCP operations must not bypass business permissions or accidentally invoke client-facing notification workflows.

## Architecture direction

1. Add a separately authenticated MCP transport endpoint using the official MCP TypeScript SDK and Streamable HTTP transport.
2. The current static bearer-token verifier is a development-only protocol-test gate. It is not the final ChatGPT authentication design. Before any public deployment, replace it with OAuth 2.1 Authorization Code + PKCE, resource/audience validation, issuer/signature/expiry checks, refresh-token rotation, and protected-resource / authorization-server metadata compatible with ChatGPT CIMD or DCR. Prefer a maintained identity provider rather than inventing a production identity system.
3. Keep MCP authentication separate from browser cookie sessions. Never reuse the owner password, session cookie, database URL, or scheduler token as an MCP credential.
3. Put business and task operations behind a shared application service layer. The MCP adapter should call those services rather than duplicate SQL or call private UI routes.
4. Keep each tool small and explicit, with strict Zod input schemas, bounded result sizes, and stable error codes.
5. Derive the caller identity from verified MCP credentials. Enforce owner/member role and per-business read/write permissions on every operation.
6. Use idempotency keys for create operations where possible, and return stable entity IDs so follow-up requests can target the right records.
7. Treat task notifications as a separate policy. Test operations must run in a notification-suppressed sandbox; production notification behavior must remain explicit and consistent with the existing app.
8. Add a capability registry/versioning convention so future TaskXVS features can be exposed by adding tools without redesigning transport or authentication.

## Initial tool groups

- Discovery: list businesses, get business, list team members (only fields visible to the authenticated caller).
- Tasks: list/search tasks, get task, create task, update task details, change task status, delete task (with confirmation semantics).
- Businesses: list/get/create/update/archive/restore business.
- Categories: list/create/update/delete categories.
- Activity: read activity history with pagination.
- Future modules: attachments, reports, notifications, and newly added TaskXVS capabilities after their application services and permission rules are documented.

## Safety requirements

- Never point development credentials at production.
- No client business may be used for write tests.
- The dedicated `Shakil demo` business in the isolated Neon branch is the only permitted test target.
- No test may enqueue WhatsApp/email notifications or contact a real recipient.
- Destructive operations require explicit confirmation and must be tested only against disposable sandbox records.
- Do not deploy, merge to `taskxvs-production`, or change production Render/Neon resources without the owner's explicit authorization.

## ChatGPT connection compatibility gate

A technically working MCP server is not sufficient by itself. ChatGPT custom MCP connections with write tools currently require an eligible ChatGPT Business or Enterprise/Edu workspace; Pro is limited to read-only custom MCP use. The current account is Go, so direct ChatGPT write-tool connection is not currently available on this plan. Confirm the account/workspace entitlement before production connection work or any subscription change.

## Verification gates

- Unit tests for input validation, permission decisions, notification policy, and tool result serialization.
- MCP protocol tests for initialize, tools/list, tools/call, malformed input, unauthorized access, and transport errors.
- Integration tests against the isolated Neon branch only.
- Regression tests for existing browser API behavior and notification workflows.
- End-to-end test: create a sandbox business, create a task under it, read it back, update it, change status with the required confirmation, and verify no notification rows were created for the sandbox business.
- Review dependency versions and ChatGPT MCP connection compatibility before production rollout.

## Current checkpoint

The development branch contains an initial Streamable HTTP MCP endpoint, business/task tools, bearer-token gate for isolated protocol testing, and protocol tests. The bearer-token gate is temporary and is not ChatGPT-production-ready; OAuth 2.1 remains a release blocker. The sandbox branch contains the `Shakil demo` business and `MCP connector sandbox smoke test` task. Their business-scoped activity and WhatsApp notification counts were verified as zero before MCP implementation.
