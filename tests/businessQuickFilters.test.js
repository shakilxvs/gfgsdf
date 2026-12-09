import test from "node:test";
import assert from "node:assert/strict";
import { applyBusinessTaskStatusFilter } from "../src/overviewDateFilter.js";

const today = "2026-12-09";
const tasks = [
  { id: "todo", status: "todo", priority: "normal", deadline: "2026-12-20" },
  { id: "todo-delayed", status: "todo", priority: "normal", deadline: "2026-12-08" },
  { id: "in-progress", status: "in_progress", priority: "normal", deadline: "2026-12-20" },
  { id: "in-progress-delayed", status: "in_progress", priority: "normal", deadline: "2026-12-07" },
  { id: "priority-urgent", status: "todo", priority: "urgent", deadline: "2026-12-20" },
  { id: "due-soon", status: "in_progress", priority: "high", deadline: "2026-12-10" },
  { id: "completed", status: "done", priority: "urgent", deadline: "2026-12-08" }
];

function ids(status) {
  return applyBusinessTaskStatusFilter(tasks, status, today).map(task => task.id).sort();
}

test("Open quick filter shows every To Do task, including delayed To Do tasks", () => {
  assert.deepEqual(ids("todo"), ["priority-urgent", "todo", "todo-delayed"]);
});

test("In progress quick filter shows only in-progress tasks", () => {
  assert.deepEqual(ids("in_progress"), ["due-soon", "in-progress", "in-progress-delayed"]);
});

test("Completed quick filter shows completed tasks only", () => {
  assert.deepEqual(ids("done"), ["completed"]);
});

test("Delayed quick filter includes overdue open tasks but excludes completed tasks", () => {
  assert.deepEqual(ids("delayed"), ["in-progress-delayed", "todo-delayed"]);
});

test("Urgent quick filter includes urgent-priority tasks and tasks due within two days", () => {
  assert.deepEqual(ids("urgent"), ["due-soon", "priority-urgent"]);
});

test("Clearing the quick filter returns the unfiltered task set", () => {
  assert.deepEqual(ids(""), tasks.map(task => task.id).sort());
});
