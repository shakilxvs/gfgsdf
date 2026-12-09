function toDateKey(date) {
  return date.toISOString().slice(0, 10);
}

export function getCalendarGridDates(monthStart) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(monthStart || ""))) {
    throw new Error("Calendar month must be a YYYY-MM-DD date.");
  }
  const firstDay = new Date(`${monthStart.slice(0, 7)}-01T00:00:00.000Z`);
  const gridStart = new Date(firstDay);
  const monthOffset = firstDay.getUTCDay();
  gridStart.setUTCDate(gridStart.getUTCDate() - monthOffset);
  const [year, month] = monthStart.slice(0, 7).split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const requiredCells = Math.ceil((monthOffset + daysInMonth) / 7) * 7;

  return Array.from({ length: requiredCells }, (_, index) => {
    const date = new Date(gridStart);
    date.setUTCDate(gridStart.getUTCDate() + index);
    return toDateKey(date);
  });
}

export function filterCalendarTasks(tasks, businesses, filters = {}, today) {
  const allowedBusinessIds = new Set((businesses || [])
    .filter(business => !business.archived)
    .map(business => String(business.id)));

  return (tasks || []).filter(task => {
    const deadline = String(task.deadline || "").slice(0, 10);
    if (!deadline || !allowedBusinessIds.has(String(task.business_id))) return false;
    if (filters.businessId && String(task.business_id) !== String(filters.businessId)) return false;
    if (Array.isArray(filters.categoryIds) && filters.categoryIds.length > 0 &&
      !filters.categoryIds.map(String).includes(String(task.category_id || ""))) return false;
    if (filters.categoryId && String(task.category_id || "") !== String(filters.categoryId)) return false;

    const overdue = task.status !== "done" && today && deadline < today;
    if (filters.status === "open" && task.status === "done") return false;
    if (filters.status === "todo" && task.status !== "todo") return false;
    if (filters.status === "in_progress" && task.status !== "in_progress") return false;
    if (filters.status === "done" && task.status !== "done") return false;
    if (filters.status === "overdue" && !overdue) return false;

    if (filters.priority && task.priority !== filters.priority) return false;
    return true;
  });
}

export function getCalendarDayCounts(tasks) {
  const counts = Object.create(null);
  for (const task of tasks || []) {
    const deadline = String(task.deadline || "").slice(0, 10);
    if (deadline) counts[deadline] = (counts[deadline] || 0) + 1;
  }
  return counts;
}

export function getCalendarMonthSummary(tasks, monthStart) {
  const monthKey = String(monthStart || "").slice(0, 7);
  const monthTasks = (tasks || []).filter(task =>
    String(task.deadline || "").slice(0, 7) === monthKey
  );
  const dayCounts = getCalendarDayCounts(monthTasks);
  const busyDates = Object.keys(dayCounts);
  const [year, month] = monthKey.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const busiestDate = busyDates.sort((a, b) =>
    dayCounts[b] - dayCounts[a] || a.localeCompare(b)
  )[0] || null;

  return {
    taskCount: monthTasks.length,
    busyDays: busyDates.length,
    freeDays: Math.max(0, daysInMonth - busyDates.length),
    busiestDate,
    busiestCount: busiestDate ? dayCounts[busiestDate] : 0,
    daysInMonth
  };
}

export function getCalendarMonthLabel(monthStart) {
  const date = new Date(`${String(monthStart).slice(0, 7)}-01T00:00:00.000Z`);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function getCalendarDayStatusCounts(tasks, today) {
  const counts = Object.create(null);
  for (const task of tasks || []) {
    const deadline = String(task.deadline || "").slice(0, 10);
    if (!deadline) continue;
    const day = counts[deadline] || {
      total: 0, todo: 0, inProgress: 0, done: 0, delayed: 0
    };
    day.total += 1;

    if (task.status === "done") {
      day.done += 1;
    } else if (today && deadline < today) {
      // Delayed is a derived state that takes precedence over To do/In progress.
      day.delayed += 1;
    } else if (task.status === "in_progress") {
      day.inProgress += 1;
    } else {
      day.todo += 1;
    }
    counts[deadline] = day;
  }
  return counts;
}

export function getCalendarCategoryOptions(categories, businessId = "") {
  const groups = new Map();
  for (const category of categories || []) {
    if (businessId && String(category.business_id) !== String(businessId)) continue;
    const name = String(category.name || "").trim();
    const id = String(category.id || "");
    if (!name || !id) continue;
    const key = name.toLocaleLowerCase();
    const group = groups.get(key) || {
      key,
      name,
      ids: [],
      businessIds: []
    };
    if (!group.ids.includes(id)) group.ids.push(id);
    const ownerId = String(category.business_id || "");
    if (ownerId && !group.businessIds.includes(ownerId)) group.businessIds.push(ownerId);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(group => ({
      ...group,
      businessCount: group.businessIds.length
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}


export function getCalendarActiveStatusCount(day = {}) {
  return ["todo", "inProgress", "done", "delayed"]
    .filter(key => Number(day[key] || 0) > 0).length;
}


export function shouldCompactCalendarStatusPills(gridDateCount, activeStatusCount) {
  const weekRows = Math.ceil(Number(gridDateCount || 0) / 7);
  const totalPillCount = Number(activeStatusCount || 0) + 1; // status counters plus the total-count pill
  return weekRows >= 6 && totalPillCount >= 4;
}
