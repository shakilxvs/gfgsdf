const PRIORITY_ORDER = { urgent: 0, high: 1, normal: 2, low: 3 };

function deadlineDays(task, today) {
  if (!task?.deadline || !today) return null;
  const deadlineTime = Date.parse(`${task.deadline}T00:00:00Z`);
  const todayTime = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(deadlineTime) || !Number.isFinite(todayTime)) return null;
  return Math.round((deadlineTime - todayTime) / 86400000);
}

function priorityRank(task) {
  return PRIORITY_ORDER[task?.priority] ?? PRIORITY_ORDER.normal;
}

function bucketFor(task, today) {
  if (task?.status === "done") return 5;

  const days = deadlineDays(task, today);

  // Every overdue open task comes first. The closest overdue date leads.
  if (days !== null && days < 0) return 0;

  // Tasks due today are grouped by priority: Urgent, High, Normal (Medium), Low.
  if (days === 0) return 1;

  // Future tasks with a deliberate priority come before ordinary dated work.
  // Normal is the app's existing Medium-level default priority.
  if (days !== null && days > 0 && task?.priority !== "low") return 2;

  // Remaining dated tasks are sorted by their nearest upcoming deadline.
  if (days !== null) return 3;

  // No-deadline work stays after every dated task, regardless of priority.
  return 4;
}

function compareText(a, b) {
  return String(a ?? "").localeCompare(String(b ?? ""));
}

function compareManual(a, b, sortMode) {
  switch (sortMode) {
    case "newest":
      return compareText(b.created_at, a.created_at);
    case "oldest":
      return compareText(a.created_at, b.created_at);
    case "updated":
      return compareText(b.updated_at, a.updated_at);
    case "deadline_latest":
      return compareText(b.deadline, a.deadline);
    case "priority":
    case "priority_high":
      return priorityRank(a) - priorityRank(b);
    case "priority_low":
      return priorityRank(b) - priorityRank(a);
    case "title_az":
      return compareText(a.title, b.title);
    case "title_za":
      return compareText(b.title, a.title);
    default:
      return 0;
  }
}

/**
 * Default ordering used across workspace lists, business lists and search:
 * 1. Overdue open tasks, closest overdue date first.
 * 2. Tasks due today, Urgent > High > Normal (Medium) > Low.
 * 3. Future Urgent > High > Normal (Medium) tasks, then nearest deadline.
 * 4. Remaining dated tasks, nearest deadline first.
 * 5. Tasks without a deadline.
 * 6. Completed tasks.
 *
 * An explicitly selected sort mode replaces the automatic ordering globally.
 * Filtering only narrows the dataset; the default order remains consistent.
 * The input array is never mutated.
 */
export function smartSortTasks(tasks, today, sortMode = "deadline") {
  const source = Array.isArray(tasks) ? tasks : [];
  const indexed = source.map((task, index) => ({ task, index }));

  // A non-default sort is an explicit user choice, so honor it across the
  // entire filtered result instead of retaining automatic urgency buckets.
  if (sortMode && sortMode !== "deadline") {
    return indexed
      .sort((left, right) =>
        compareManual(left.task, right.task, sortMode) || left.index - right.index
      )
      .map(item => item.task);
  }

  return indexed
    .map(item => ({ ...item, bucket: bucketFor(item.task, today) }))
    .sort((left, right) => {
      if (left.bucket !== right.bucket) return left.bucket - right.bucket;

      const a = left.task;
      const b = right.task;

      if (left.bucket === 0) {
        // Most recently overdue comes first, then higher priority.
        return compareText(b.deadline, a.deadline)
          || priorityRank(a) - priorityRank(b)
          || left.index - right.index;
      }

      if (left.bucket === 1) {
        // Due today: Urgent, High, Normal (Medium), then Low.
        return priorityRank(a) - priorityRank(b) || left.index - right.index;
      }

      if (left.bucket === 2) {
        // Future prioritized work: priority first, then nearest date.
        return priorityRank(a) - priorityRank(b)
          || compareText(a.deadline, b.deadline)
          || left.index - right.index;
      }

      if (left.bucket === 3) {
        return compareText(a.deadline, b.deadline) || left.index - right.index;
      }

      // No-deadline and completed groups retain a predictable recent-update order.
      return compareText(b.updated_at, a.updated_at) || left.index - right.index;
    })
    .map(item => item.task);
}
