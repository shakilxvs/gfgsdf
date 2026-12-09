import test from "node:test";
import assert from "node:assert/strict";
import { applyBusinessTaskStatusFilter, applyOverviewTaskFilters, filterOverviewTasks, getOverviewMetrics, getOverviewRangeBounds } from "../src/overviewDateFilter.js";

const TODAY="2026-11-28";
function task(id,{deadline=null,created_date="2026-11-28",status="todo",priority="normal"}={}) { return {id,deadline,created_date,status,priority}; }

test("date range bounds are inclusive and use correct month end",()=>{
  assert.deepEqual(getOverviewRangeBounds({range:"today",today:TODAY}),[TODAY,TODAY]);
  assert.deepEqual(getOverviewRangeBounds({range:"7",today:TODAY}),["2026-11-28","2026-12-05"]);
  assert.deepEqual(getOverviewRangeBounds({range:"30",today:TODAY}),["2026-11-28","2026-12-28"]);
  assert.deepEqual(getOverviewRangeBounds({range:"month",today:TODAY}),["2026-11-01","2026-11-30"]);
  assert.deepEqual(getOverviewRangeBounds({range:"month",today:"2026-02-10"}),["2026-02-01","2026-02-28"]);
  assert.deepEqual(getOverviewRangeBounds({range:"custom",today:TODAY,customFrom:"2026-11-20",customTo:"2026-11-28"}),["2026-11-20","2026-11-28"]);
});

test("range filter consistently applies to all statuses and no-deadline tasks",()=>{
  const tasks=[task("before",{deadline:"2026-11-27",status:"done"}),task("today-open",{deadline:TODAY}),task("today-done",{deadline:TODAY,status:"done"}),task("no-deadline-created-today"),task("after",{deadline:"2026-11-29"})];
  assert.deepEqual(filterOverviewTasks(tasks,{range:"today",today:TODAY}).map(item=>item.id),["today-open","today-done","no-deadline-created-today"]);
});

test("All time keeps every task; invalid custom ranges return none",()=>{
  const tasks=[task("one"),task("two",{deadline:"2026-12-01"})];
  assert.equal(filterOverviewTasks(tasks,{range:"all",today:TODAY}).length,2);
  assert.deepEqual(filterOverviewTasks(tasks,{range:"custom",today:TODAY,customFrom:"2026-11-29",customTo:"2026-11-28"}),[]);
  assert.deepEqual(filterOverviewTasks(tasks,{range:"custom",today:TODAY,customFrom:"",customTo:""}),[]);
});

test("status and priority filters operate on the shared dataset",()=>{
  const tasks=[task("todo",{deadline:TODAY,priority:"high"}),task("progress",{deadline:"2026-11-29",status:"in_progress",priority:"urgent"}),task("done",{deadline:TODAY,status:"done",priority:"high"}),task("delayed",{deadline:"2026-11-27"})];
  assert.deepEqual(applyOverviewTaskFilters(tasks,{status:"open",priority:"all"},TODAY).map(item=>item.id),["todo","delayed"]);
  assert.deepEqual(applyOverviewTaskFilters(tasks,{status:"in_progress",priority:"all"},TODAY).map(item=>item.id),["progress"]);
  assert.deepEqual(applyOverviewTaskFilters(tasks,{status:"completed",priority:"all"},TODAY).map(item=>item.id),["done"]);
  assert.deepEqual(applyOverviewTaskFilters(tasks,{status:"urgent",priority:"urgent"},TODAY).map(item=>item.id),["progress"]);
  assert.deepEqual(applyOverviewTaskFilters(tasks,{status:"delayed",priority:"all"},TODAY).map(item=>item.id),["delayed"]);
});

test("cards and progress use the exact task subset",()=>{
  const tasks=[task("todo",{deadline:TODAY,priority:"urgent"}),task("progress",{deadline:"2026-11-29",status:"in_progress"}),task("done",{deadline:TODAY,status:"done",priority:"high"}),task("delayed",{deadline:"2026-11-27"})];
  assert.deepEqual(getOverviewMetrics(tasks,TODAY),{total:4,open:2,inProgress:1,completed:1,urgent:2,delayed:1,progress:25});
  const onlyDone=applyOverviewTaskFilters(tasks,{status:"completed",priority:"all"},TODAY);
  assert.deepEqual(getOverviewMetrics(onlyDone,TODAY),{total:1,open:0,inProgress:0,completed:1,urgent:0,delayed:0,progress:100});
  // Quick-filtering the visible task list must not recalculate the cards or overall progress.
  assert.deepEqual(getOverviewMetrics(tasks,TODAY),{total:4,open:2,inProgress:1,completed:1,urgent:2,delayed:1,progress:25});
});


test("business Status filter includes Delayed as overdue open tasks only",()=>{
  const tasks=[
    task("overdue-todo",{deadline:"2026-11-27",status:"todo"}),
    task("overdue-progress",{deadline:"2026-11-26",status:"in_progress"}),
    task("due-today",{deadline:TODAY,status:"todo"}),
    task("future",{deadline:"2026-11-29",status:"todo"}),
    task("completed-overdue",{deadline:"2026-11-27",status:"done"})
  ];
  assert.deepEqual(
    applyBusinessTaskStatusFilter(tasks,"delayed",TODAY).map(item=>item.id),
    ["overdue-todo","overdue-progress"]
  );
});

test("business Status filter retains existing status values and all-status behavior",()=>{
  const tasks=[
    task("todo",{status:"todo"}),
    task("progress",{status:"in_progress"}),
    task("completed",{status:"done"}),
    task("delayed",{deadline:"2026-11-27",status:"todo"})
  ];
  assert.deepEqual(applyBusinessTaskStatusFilter(tasks,"todo",TODAY).map(item=>item.id),["todo","delayed"]);
  assert.deepEqual(applyBusinessTaskStatusFilter(tasks,"done",TODAY).map(item=>item.id),["completed"]);
  assert.deepEqual(applyBusinessTaskStatusFilter(tasks,"",TODAY).map(item=>item.id),["todo","progress","completed","delayed"]);
});
