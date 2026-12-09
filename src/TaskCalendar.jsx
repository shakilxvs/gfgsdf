import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight, CalendarCheck, CalendarDays, ChevronDown, ChevronLeft,
  ChevronRight, CircleAlert, CircleCheck, CircleDot, ListChecks, LoaderCircle, Search, X
} from "lucide-react";
import {
  filterCalendarTasks, getCalendarCategoryOptions, getCalendarDayCounts,
  getCalendarDayStatusCounts, getCalendarActiveStatusCount,
  shouldCompactCalendarStatusPills, getCalendarGridDates, getCalendarMonthLabel,
  getCalendarMonthSummary
} from "./taskCalendar.js";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATUS_LABELS = {
  todo: "To do",
  in_progress: "In progress",
  done: "Completed"
};
const PRIORITY_LABELS = {
  urgent: "Urgent",
  high: "High",
  normal: "Normal",
  low: "Low"
};
const PRIORITY_ORDER = { urgent: 0, high: 1, normal: 2, low: 3 };

function monthStartFor(value) {
  return `${String(value || "").slice(0, 7)}-01`;
}

function longDateLabel(value) {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString("en-US", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
  });
}

function shortDateLabel(value) {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString("en-US", {
    day: "numeric", month: "short", timeZone: "UTC"
  });
}

function getTaskStatus(task, today) {
  if (task.status !== "done" && task.deadline < today) {
    return { label: "Delayed", tone: "delayed", Icon: CircleAlert, animated: false };
  }
  if (task.status === "done") return { label: "Completed", tone: "completed", Icon: CircleCheck, animated: false };
  if (task.status === "in_progress") return { label: "In progress", tone: "in-progress", Icon: LoaderCircle, animated: true };
  return { label: "To do", tone: "todo", Icon: CircleDot, animated: false };
}

export default function TaskCalendar({ tasks, businesses, categories, today, onClose, onViewTask }) {
  const [monthStart, setMonthStart] = useState(() => monthStartFor(today));
  const [selectedDate, setSelectedDate] = useState(today);
  const [filters, setFilters] = useState({
    businessId: "", categoryIds: [], categoryKey: "", status: "all", priority: ""
  });
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");
  const categoryFilterRef = useRef(null);

  const categoryOptions = useMemo(
    () => getCalendarCategoryOptions(categories, filters.businessId),
    [categories, filters.businessId]
  );
  const selectedCategory = categoryOptions.find(option => option.key === filters.categoryKey) || null;
  const searchedCategories = useMemo(() => {
    const query = categorySearch.trim().toLocaleLowerCase();
    return query
      ? categoryOptions.filter(option => option.name.toLocaleLowerCase().includes(query))
      : categoryOptions;
  }, [categoryOptions, categorySearch]);

  const filteredTasks = useMemo(() => filterCalendarTasks(
    tasks, businesses, filters, today
  ), [tasks, businesses, filters, today]);

  const dayCounts = useMemo(() => getCalendarDayCounts(filteredTasks), [filteredTasks]);
  const dayStatusCounts = useMemo(
    () => getCalendarDayStatusCounts(filteredTasks, today),
    [filteredTasks, today]
  );
  const gridDates = useMemo(() => getCalendarGridDates(monthStart), [monthStart]);
  const summary = useMemo(() => getCalendarMonthSummary(filteredTasks, monthStart), [filteredTasks, monthStart]);
  const selectedTasks = useMemo(() => filteredTasks
    .filter(task => String(task.deadline || "").slice(0, 10) === selectedDate)
    .slice()
    .sort((a, b) =>
      (a.status === "done") - (b.status === "done") ||
      (PRIORITY_ORDER[a.priority] ?? 4) - (PRIORITY_ORDER[b.priority] ?? 4) ||
      a.title.localeCompare(b.title)
    ), [filteredTasks, selectedDate]);

  const businessNames = useMemo(() => new Map(
    businesses.map(business => [String(business.id), business.name])
  ), [businesses]);

  useEffect(() => {
    const onKeyDown = event => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!categoryOpen) return undefined;
    const closeOnOutsideClick = event => {
      if (!categoryFilterRef.current?.contains(event.target)) setCategoryOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [categoryOpen]);

  function shiftMonth(amount) {
    const date = new Date(`${monthStart}T00:00:00.000Z`);
    date.setUTCMonth(date.getUTCMonth() + amount);
    const nextMonth = monthStartFor(date.toISOString().slice(0, 10));
    setMonthStart(nextMonth);
    setSelectedDate(nextMonth);
  }

  function selectDate(date) {
    setSelectedDate(date);
    if (date.slice(0, 7) !== monthStart.slice(0, 7)) {
      setMonthStart(monthStartFor(date));
    }
  }

  function goToToday() {
    setMonthStart(monthStartFor(today));
    setSelectedDate(today);
  }

  function updateFilter(key, value) {
    setFilters(current => ({
      ...current,
      [key]: value,
      ...(key === "businessId" ? { categoryIds: [], categoryKey: "" } : {})
    }));
  }

  function chooseCategory(option) {
    setFilters(current => ({
      ...current,
      categoryKey: option?.key || "",
      categoryIds: option?.ids || []
    }));
    setCategoryOpen(false);
    setCategorySearch("");
  }

  const busiestLabel = summary.busiestDate
    ? `${shortDateLabel(summary.busiestDate)} · ${summary.busiestCount} ${summary.busiestCount === 1 ? "task" : "tasks"}`
    : "No deadlines";

  return <div className="task-calendar-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="task-calendar-modal" role="dialog" aria-modal="true" aria-label="Task calendar">
      <header className="task-calendar-header">
        <div className="task-calendar-heading">
          <span className="task-calendar-heading-icon"><CalendarDays size={19}/></span>
          <div>
            <h2>Calendar</h2>
            <p>See your deadlines across assigned businesses.</p>
          </div>
        </div>
        <div className="task-calendar-header-actions">
          <span className="task-calendar-access-note">Your accessible workspaces only</span>
          <button type="button" className="task-calendar-today" onClick={goToToday}>Today</button>
          <button type="button" className="task-calendar-close" onClick={onClose} aria-label="Close calendar"><X size={18}/></button>
        </div>
      </header>

      <div className="task-calendar-toolbar">
        <div className="task-calendar-month-nav">
          <button type="button" aria-label="Previous month" onClick={() => shiftMonth(-1)}><ChevronLeft size={17}/></button>
          <h3>{getCalendarMonthLabel(monthStart)}</h3>
          <button type="button" aria-label="Next month" onClick={() => shiftMonth(1)}><ChevronRight size={17}/></button>
        </div>
        <div className="task-calendar-filters" aria-label="Calendar filters">
          <label>
            <span>Business</span>
            <select value={filters.businessId} onChange={event => updateFilter("businessId", event.target.value)}>
              <option value="">All businesses</option>
              {businesses.map(business => <option value={business.id} key={business.id}>{business.name}</option>)}
            </select>
          </label>
          <label>
            <span>Status</span>
            <select value={filters.status} onChange={event => updateFilter("status", event.target.value)}>
              <option value="all">All statuses</option>
              <option value="open">Open tasks</option>
              <option value="todo">To do</option>
              <option value="in_progress">In progress</option>
              <option value="done">Completed</option>
              <option value="overdue">Overdue</option>
            </select>
          </label>
          <label>
            <span>Priority</span>
            <select value={filters.priority} onChange={event => updateFilter("priority", event.target.value)}>
              <option value="">All priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </select>
          </label>
          <div className="task-calendar-category-filter" ref={categoryFilterRef}>
            <span className="task-calendar-filter-label">Category</span>
            <button
              type="button"
              className={`task-calendar-category-trigger ${categoryOpen ? "is-open" : ""}`}
              aria-haspopup="listbox"
              aria-expanded={categoryOpen}
              onClick={() => setCategoryOpen(open => !open)}
            >
              <span>{selectedCategory?.name || "All categories"}</span>
              <ChevronDown size={14}/>
            </button>
            {categoryOpen && <div className="task-calendar-category-menu" role="dialog" aria-label="Choose category">
              <div className="task-calendar-category-search">
                <Search size={14}/>
                <input
                  type="search"
                  value={categorySearch}
                  onChange={event => setCategorySearch(event.target.value)}
                  placeholder="Search categories..."
                  aria-label="Search categories"
                />
                {categorySearch && <button type="button" onClick={() => setCategorySearch("")} aria-label="Clear search"><X size={13}/></button>}
              </div>
              <div className="task-calendar-category-options" role="listbox" aria-label="Categories">
                <button type="button" role="option" aria-selected={!selectedCategory} className={`task-calendar-category-option ${!selectedCategory ? "is-selected" : ""}`} onClick={() => chooseCategory(null)}>
                  <span>All categories</span>
                  {!selectedCategory && <CircleCheck size={14}/>}
                </button>
                {searchedCategories.map(option => <button
                  type="button"
                  role="option"
                  aria-selected={selectedCategory?.key === option.key}
                  className={`task-calendar-category-option ${selectedCategory?.key === option.key ? "is-selected" : ""}`}
                  key={option.key}
                  onClick={() => chooseCategory(option)}
                >
                  <span className="task-calendar-category-option-copy">
                    <strong>{option.name}</strong>
                    {option.businessCount > 1 && <small>{option.businessCount} businesses</small>}
                  </span>
                  {selectedCategory?.key === option.key && <CircleCheck size={14}/>}
                </button>)}
                {!searchedCategories.length && <p className="task-calendar-category-empty">No matching categories.</p>}
              </div>
            </div>}
          </div>
        </div>
      </div>

      <div className="task-calendar-summary">
        <div className="task-calendar-summary-card">
          <span>Deadlines this month</span>
          <strong>{summary.taskCount}</strong>
        </div>
        <div className="task-calendar-summary-card">
          <span>Busy days</span>
          <strong>{summary.busyDays}</strong>
        </div>
        <div className="task-calendar-summary-card task-calendar-free-card">
          <span>Free days</span>
          <strong>{summary.freeDays}</strong>
        </div>
        <div className="task-calendar-peak">
          <span>Most scheduled</span>
          <strong>{busiestLabel}</strong>
        </div>
      </div>

      <div className="task-calendar-body">
        <div className={`task-calendar-month ${gridDates.length === 42 ? "is-six-week-month" : "is-five-week-month"}`}>
          <div className="task-calendar-weekdays">
            {WEEKDAYS.map(day => <span key={day}>{day}</span>)}
          </div>
          <div
            className="task-calendar-grid"
            style={{gridTemplateRows: `repeat(${gridDates.length / 7}, minmax(0, 1fr))`}}
          >
            {gridDates.map(date => {
              const count = dayCounts[date] || 0;
              const day = dayStatusCounts[date] || { todo: 0, inProgress: 0, done: 0, delayed: 0 };
              const currentMonth = date.slice(0, 7) === monthStart.slice(0, 7);
              const load = count >= 5 ? "packed" : count >= 3 ? "busy" : count > 0 ? "light" : "free";
              const todayDate = date === today;
              const selected = date === selectedDate;
              const hasDelayedTasks = day.delayed > 0;
              const statusParts = [
                { key: "todo", label: "To do", value: day.todo, Icon: CircleDot },
                { key: "in-progress", label: "In progress", value: day.inProgress, Icon: LoaderCircle, animated: true },
                { key: "done", label: "Completed", value: day.done, Icon: CircleCheck },
                { key: "delayed", label: "Delayed", value: day.delayed, Icon: CircleAlert }
              ];
              const visibleStatusParts = statusParts.filter(item => item.value > 0);
              const compactStatuses = shouldCompactCalendarStatusPills(
                gridDates.length,
                getCalendarActiveStatusCount(day)
              );
              const statusSummary = statusParts.map(item => `${item.value} ${item.label}`).join(", ");
              return <button
                type="button"
                key={date}
                className={`task-calendar-day ${currentMonth ? "" : "is-outside"} ${todayDate ? "is-today" : ""} ${selected ? "is-selected" : ""} ${hasDelayedTasks ? "is-overdue" : ""} ${compactStatuses ? "has-many-statuses" : ""} load-${load}`}
                onClick={() => selectDate(date)}
                aria-pressed={selected}
                aria-label={`${longDateLabel(date)}, ${count} ${count === 1 ? "task" : "tasks"} due. ${statusSummary}`}
              >
                <span className="task-calendar-day-topline">
                  <span className="task-calendar-day-number">{Number(date.slice(-2))}</span>
                  {count > 0 && <span className="task-calendar-day-pill task-calendar-day-count" aria-label={`${count} tasks`}>
                    <ListChecks size={12} strokeWidth={2.2}/><b>{count}</b>
                  </span>}
                </span>
                {count > 0
                  ? <span className="task-calendar-day-breakdown">
                      {visibleStatusParts.map(item =>
                        <span
                          className={`task-calendar-day-pill task-calendar-day-status-pill status-${item.key}`}
                          key={item.key}
                          title={`${item.value} ${item.label}`}
                          aria-label={`${item.value} ${item.label}`}
                        >
                          <item.Icon size={compactStatuses ? 11 : 13} strokeWidth={2.2} className={item.animated ? "task-status-icon-spin" : ""}/>
                          <b>{item.value}</b>
                        </span>
                      )}
                    </span>
                  : <span className="task-calendar-free-state">FREE</span>}
              </button>;
            })}
          </div>
          <div className="task-calendar-legend">
            <span><i className="legend-free"/> Free</span>
            <span><i className="legend-light"/> 1–2 tasks</span>
            <span><i className="legend-busy"/> 3–4 tasks</span>
            <span><i className="legend-packed"/> 5+ tasks</span>
          </div>
        </div>

        <aside className="task-calendar-day-panel">
          <div className="task-calendar-day-panel-heading">
            <div>
              <span className="task-calendar-eyebrow">Selected day</span>
              <h3>{longDateLabel(selectedDate)}</h3>
              <p>{selectedTasks.length} {selectedTasks.length === 1 ? "deadline" : "deadlines"}</p>
            </div>
            {selectedDate === today && <span className="task-calendar-today-pill">Today</span>}
          </div>
          {selectedTasks.length ? <div className="task-calendar-day-tasks">
            {selectedTasks.map(task => {
              const status = getTaskStatus(task, today);
              const StatusIcon = status.Icon;
              const priority = PRIORITY_LABELS[task.priority] || "Normal";
              return <button type="button" key={task.id} className="task-calendar-task" onClick={() => onViewTask(task)}>
                <span className={`task-calendar-task-status status-${status.tone}`}><StatusIcon size={14} className={status.animated ? "task-status-icon-spin" : ""}/></span>
                <span className="task-calendar-task-main">
                  <strong>{task.title}</strong>
                  <small>{businessNames.get(String(task.business_id)) || "Business"}{task.priority && task.priority !== "normal" ? ` · ${priority}` : ""}</small>
                </span>
                <span className={`task-calendar-task-badge task-status-badge task-status-${status.tone}`}>{status.label}</span>
                <ArrowUpRight size={14} className="task-calendar-task-open"/>
              </button>;
            })}
          </div> : <div className="task-calendar-clear-day">
            <span><CalendarCheck size={20}/></span>
            <strong>Nothing due</strong>
            <p>This date is clear. Enjoy the breathing room.</p>
          </div>}
          <div className="task-calendar-day-foot">
            <span className="task-calendar-day-foot-dot"/>
            Counts reflect the filters above.
          </div>
        </aside>
      </div>
    </section>
  </div>;
}
