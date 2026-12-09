import test from "node:test";
import assert from "node:assert/strict";
import {
  filterCalendarTasks,
  getCalendarCategoryOptions,
  getCalendarActiveStatusCount,
  shouldCompactCalendarStatusPills,
  getCalendarDayCounts,
  getCalendarDayStatusCounts,
  getCalendarGridDates,
  getCalendarMonthLabel,
  getCalendarMonthSummary
} from "../src/taskCalendar.js";

const businesses = [
  { id: "b1", name: "Pellishoes" },
  { id: "b2", name: "Casabella" }
];
const tasks = [
  { id: "t1", business_id: "b1", deadline: "2026-12-12", status: "todo", priority: "urgent", category_id: "c1" },
  { id: "t2", business_id: "b1", deadline: "2026-12-12", status: "done", priority: "normal", category_id: "c1" },
  { id: "t3", business_id: "b2", deadline: "2026-12-15", status: "in_progress", priority: "high", category_id: "c2" },
  { id: "t4", business_id: "unassigned", deadline: "2026-12-12", status: "todo", priority: "urgent", category_id: "c3" },
  { id: "t5", business_id: "b1", deadline: null, status: "todo", priority: "normal", category_id: "c1" },
  { id: "t6", business_id: "b1", deadline: "2026-12-01", status: "todo", priority: "high", category_id: "c1" }
];

test("calendar grid uses only the five rows required for December 2026", () => {
  const dates = getCalendarGridDates("2026-12-01");
  assert.equal(dates.length, 35);
  assert.equal(new Date(dates[0] + "T00:00:00Z").getUTCDay(), 0);
  assert.equal(dates[0], "2026-11-29");
  assert.equal(dates[13], "2026-12-12");
  assert.equal(dates.at(-1), "2027-01-02");
});

test("calendar grid uses six rows when the month actually needs them", () => {
  const dates = getCalendarGridDates("2027-01-01");
  assert.equal(dates.length, 42);
  assert.equal(dates[0], "2026-12-27");
  assert.equal(dates.at(-1), "2027-02-06");
});

test("calendar grid handles leap-year February without an unnecessary row", () => {
  const dates = getCalendarGridDates("2024-02-01");
  assert.equal(dates.length, 35);
  assert.equal(dates.includes("2024-02-29"), true);
  assert.equal(dates.at(-1), "2024-03-02");
});

test("calendar only includes deadlines in businesses visible to the current user", () => {
  const result = filterCalendarTasks(tasks, businesses, {}, "2026-12-09");
  assert.deepEqual(result.map(task => task.id), ["t1", "t2", "t3", "t6"]);
});

test("calendar filters by business, category, status, and priority", () => {
  const result = filterCalendarTasks(tasks, businesses, {
    businessId: "b1",
    categoryId: "c1",
    status: "open",
    priority: "urgent"
  }, "2026-12-09");
  assert.deepEqual(result.map(task => task.id), ["t1"]);
});

test("overdue filter excludes completed tasks and uses the supplied local date", () => {
  const result = filterCalendarTasks(tasks, businesses, {
    status: "overdue"
  }, "2026-12-12");
  assert.deepEqual(result.map(task => task.id), ["t6"]);
});

test("calendar day counts count only tasks with deadlines", () => {
  const result = filterCalendarTasks(tasks, businesses, {}, "2026-12-09");
  const counts = getCalendarDayCounts(result);
  assert.equal(counts["2026-12-12"], 2);
  assert.equal(counts["2026-12-15"], 1);
  assert.equal(counts["2026-12-01"], 1);
});

test("monthly summary identifies scheduled days and free days", () => {
  const result = filterCalendarTasks(tasks, businesses, {}, "2026-12-09");
  const summary = getCalendarMonthSummary(result, "2026-12-01");
  assert.equal(summary.taskCount, 4);
  assert.equal(summary.busyDays, 3);
  assert.equal(summary.freeDays, 28);
  assert.equal(summary.busiestDate, "2026-12-12");
  assert.equal(summary.busiestCount, 2);
});

test("month label is stable and readable", () => {
  assert.equal(getCalendarMonthLabel("2026-12-01"), "December 2026");
});

test("date status breakdown separates To do, In progress, Done, and overdue Delayed", () => {
  const result = filterCalendarTasks(tasks, businesses, {}, "2026-12-09");
  const counts = getCalendarDayStatusCounts(result, "2026-12-09");
  assert.deepEqual(counts["2026-12-12"], {
    total: 2, todo: 1, inProgress: 0, done: 1, delayed: 0
  });
  assert.deepEqual(counts["2026-12-15"], {
    total: 1, todo: 0, inProgress: 1, done: 0, delayed: 0
  });
  assert.deepEqual(counts["2026-12-01"], {
    total: 1, todo: 0, inProgress: 0, done: 0, delayed: 1
  });
});

test("completed tasks stay Done even when their original deadline is in the past", () => {
  const result = getCalendarDayStatusCounts([
    { id: "done-old", deadline: "2026-12-01", status: "done" }
  ], "2026-12-09");
  assert.equal(result["2026-12-01"].done, 1);
  assert.equal(result["2026-12-01"].delayed, 0);
});

test("category filter options deduplicate matching names across assigned businesses", () => {
  const options = getCalendarCategoryOptions([
    { id: "a1", business_id: "b1", name: "Ads & Campaigns" },
    { id: "a2", business_id: "b2", name: "Ads & Campaigns" },
    { id: "a3", business_id: "b3", name: " ads & campaigns " },
    { id: "c1", business_id: "b1", name: "Analytics" }
  ]);
  assert.equal(options.length, 2);
  const ads = options.find(option => option.key === "ads & campaigns");
  assert.deepEqual(ads.ids, ["a1", "a2", "a3"]);
  assert.equal(ads.businessCount, 3);
});

test("category filter options are scoped to the selected assigned business", () => {
  const options = getCalendarCategoryOptions([
    { id: "a1", business_id: "b1", name: "Ads & Campaigns" },
    { id: "a2", business_id: "b2", name: "Ads & Campaigns" },
    { id: "c1", business_id: "b1", name: "Analytics" }
  ], "b1");
  assert.deepEqual(options.map(option => option.name), ["Ads & Campaigns", "Analytics"]);
  assert.deepEqual(options[0].ids, ["a1"]);
  assert.equal(options[0].businessCount, 1);
});

test("selecting a shared category name filters all matching category IDs without crossing access scope", () => {
  const sharedCategoryTasks = [
    { id: "a1", business_id: "b1", deadline: "2026-12-12", status: "todo", category_id: "cat-b1" },
    { id: "a2", business_id: "b2", deadline: "2026-12-12", status: "done", category_id: "cat-b2" },
    { id: "a3", business_id: "unassigned", deadline: "2026-12-12", status: "todo", category_id: "cat-hidden" },
    { id: "a4", business_id: "b1", deadline: "2026-12-12", status: "todo", category_id: "other" }
  ];
  const visible = filterCalendarTasks(sharedCategoryTasks, businesses, {
    categoryIds: ["cat-b1", "cat-b2"]
  }, "2026-12-09");
  assert.deepEqual(visible.map(task => task.id), ["a1", "a2"]);
});

test("overdue dates expose Delayed instead of To do or In progress", () => {
  const counts = getCalendarDayStatusCounts([
    { id: "late-todo", deadline: "2026-12-01", status: "todo" },
    { id: "late-progress", deadline: "2026-12-01", status: "in_progress" },
    { id: "done", deadline: "2026-12-01", status: "done" },
    { id: "future-todo", deadline: "2026-12-12", status: "todo" },
    { id: "future-progress", deadline: "2026-12-12", status: "in_progress" }
  ], "2026-12-09");
  assert.deepEqual(counts["2026-12-01"], {
    total: 3, todo: 0, inProgress: 0, done: 1, delayed: 2
  });
  assert.deepEqual(counts["2026-12-12"], {
    total: 2, todo: 1, inProgress: 1, done: 0, delayed: 0
  });
});


test("calendar status density becomes compact only when at least three status types are present", () => {
  assert.equal(getCalendarActiveStatusCount({ todo: 5, inProgress: 1, done: 7, delayed: 0 }), 3);
  assert.equal(getCalendarActiveStatusCount({ todo: 1, inProgress: 0, done: 1, delayed: 0 }), 2);
  assert.equal(getCalendarActiveStatusCount({ todo: 0, inProgress: 0, done: 0, delayed: 1 }), 1);
});


test("calendar status pills compact only for six-row months with four or more total pills", () => {
  // Three active status counters plus the total-count pill = four pills.
  assert.equal(shouldCompactCalendarStatusPills(42, 3), true);
  // Two active status counters plus the total-count pill = three pills.
  assert.equal(shouldCompactCalendarStatusPills(42, 2), false);
  // Five-row months keep the normal pill size even with all four status counters.
  assert.equal(shouldCompactCalendarStatusPills(35, 4), false);
  // A six-row month without enough counters should not compact.
  assert.equal(shouldCompactCalendarStatusPills(42, 1), false);
});
