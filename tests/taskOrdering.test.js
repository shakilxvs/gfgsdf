import test from "node:test";
import assert from "node:assert/strict";
import { smartSortTasks } from "../src/taskOrdering.js";

const TODAY = "2026-11-26";

function task(id, overrides = {}) {
  return {
    id,
    title: id,
    status: "todo",
    priority: "normal",
    deadline: null,
    created_at: "2026-11-01T10:00:00.000Z",
    updated_at: "2026-11-01T10:00:00.000Z",
    ...overrides
  };
}

test("uses the requested global default order: overdue, due today by priority, priority work, dates, no deadline, completed", () => {
  const tasks = [
    task("no-deadline", { updated_at: "2026-11-20T10:00:00.000Z" }),
    task("december-20", { deadline: "2026-12-20" }),
    task("due-today-normal", { deadline: TODAY }),
    task("urgent-future", { priority: "urgent", deadline: "2026-12-12" }),
    task("overdue-older", { deadline: "2026-11-20" }),
    task("high-today", { priority: "high", deadline: TODAY }),
    task("december-5", { deadline: "2026-12-05" }),
    task("completed-overdue", { status: "done", deadline: "2026-11-01", priority: "urgent" }),
    task("overdue-nearer", { deadline: "2026-11-25" }),
    task("medium-future", { priority: "normal", deadline: "2026-12-05" }),
    task("urgent-today", { priority: "urgent", deadline: TODAY }),
    task("high-future", { priority: "high", deadline: "2026-12-20" }),
    task("low-today", { priority: "low", deadline: TODAY }),
    task("no-deadline-urgent", { priority: "urgent" })
  ];

  assert.deepEqual(
    smartSortTasks(tasks, TODAY).map(item => item.id),
    [
      "overdue-nearer",
      "overdue-older",
      "urgent-today",
      "high-today",
      "due-today-normal",
      "low-today",
      "urgent-future",
      "high-future",
      "december-5",
      "medium-future",
      "december-20",
      "no-deadline",
      "no-deadline-urgent",
      "completed-overdue"
    ]
  );
});

test("orders same-priority future tasks by nearest deadline", () => {
  const tasks = [
    task("urgent-dec-20", { priority: "urgent", deadline: "2026-12-20" }),
    task("urgent-dec-5", { priority: "urgent", deadline: "2026-12-05" }),
    task("high-dec-12", { priority: "high", deadline: "2026-12-12" }),
    task("urgent-dec-12", { priority: "urgent", deadline: "2026-12-12" })
  ];

  assert.deepEqual(
    smartSortTasks(tasks, TODAY).map(item => item.id),
    ["urgent-dec-5", "urgent-dec-12", "urgent-dec-20", "high-dec-12"]
  );
});

test("overdue tasks appear before due-today tasks and the most recently overdue deadline comes first", () => {
  const tasks = [
    task("due-today", { deadline: TODAY, priority: "urgent" }),
    task("overdue-3", { deadline: "2026-11-23" }),
    task("overdue-1", { deadline: "2026-11-25" }),
    task("overdue-2", { deadline: "2026-11-24" })
  ];

  assert.deepEqual(
    smartSortTasks(tasks, TODAY).map(item => item.id),
    ["overdue-1", "overdue-2", "overdue-3", "due-today"]
  );
});

test("keeps no-deadline tasks after all dated open tasks and completed tasks at the very bottom", () => {
  const tasks = [
    task("completed-no-deadline", { status: "done" }),
    task("urgent-no-deadline", { priority: "urgent" }),
    task("future", { deadline: "2026-12-05" }),
    task("completed-dated", { status: "done", deadline: "2026-11-27" })
  ];

  assert.deepEqual(
    smartSortTasks(tasks, TODAY).map(item => item.id),
    ["future", "urgent-no-deadline", "completed-no-deadline", "completed-dated"]
  );
});

test("an explicitly selected sort overrides the automatic urgency ordering globally", () => {
  const tasks = [
    task("overdue-z", { deadline: "2026-11-20", title: "Zebra" }),
    task("urgent-a", { priority: "urgent", deadline: "2026-12-20", title: "Apple" }),
    task("today-m", { deadline: TODAY, title: "Mango" })
  ];

  assert.deepEqual(
    smartSortTasks(tasks, TODAY, "title_az").map(item => item.id),
    ["urgent-a", "today-m", "overdue-z"]
  );
});

test("priority sorting uses Urgent, High, Normal (Medium), Low", () => {
  const tasks = [
    task("low", { priority: "low" }),
    task("normal", { priority: "normal" }),
    task("high", { priority: "high" }),
    task("urgent", { priority: "urgent" })
  ];

  assert.deepEqual(
    smartSortTasks(tasks, TODAY, "priority_high").map(item => item.id),
    ["urgent", "high", "normal", "low"]
  );
});

test("does not mutate the input array", () => {
  const tasks = [
    task("later", { deadline: "2026-12-20" }),
    task("sooner", { deadline: "2026-12-05" })
  ];
  const originalIds = tasks.map(item => item.id);

  smartSortTasks(tasks, TODAY);

  assert.deepEqual(tasks.map(item => item.id), originalIds);
});
