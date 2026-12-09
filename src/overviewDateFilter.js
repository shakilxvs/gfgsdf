function addDays(date, amount) {
  const value=new Date(date+"T00:00:00Z");
  value.setUTCDate(value.getUTCDate()+amount);
  return value.toISOString().slice(0,10);
}

function isOpen(task) { return task.status!=="done"; }
function isOverdue(task,today) {
  const deadline=String(task.deadline||"").slice(0,10);
  return isOpen(task)&&Boolean(deadline)&&deadline<today;
}
function isDueSoon(task,today) {
  const deadline=String(task.deadline||"").slice(0,10);
  return isOpen(task)&&Boolean(deadline)&&deadline>=today&&deadline<=addDays(today,2);
}

/** Inclusive boundaries for the Overview date selector. */
export function getOverviewRangeBounds({range,today,customFrom="",customTo=""}) {
  if(range==="today")return [today,today];
  if(range==="7")return [today,addDays(today,7)];
  if(range==="30")return [today,addDays(today,30)];
  if(range==="month") {
    const [year,month]=today.slice(0,7).split("-").map(Number);
    const lastDay=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
    return [today.slice(0,7)+"-01",lastDay];
  }
  if(range==="custom")return [customFrom,customTo];
  return ["",""];
}

/** Apply the date range consistently to all statuses, using deadline or creation date. */
export function filterOverviewTasks(tasks,rangeOptions) {
  if(rangeOptions.range==="all")return [...tasks];
  const [from,to]=getOverviewRangeBounds(rangeOptions);
  if(!from||!to||from>to)return [];
  return tasks.filter(task=>{
    const anchor=String(task.deadline||task.created_date||"").slice(0,10);
    return Boolean(anchor)&&anchor>=from&&anchor<=to;
  });
}

/** Apply status and priority filters to the one Overview dataset. */
export function applyOverviewTaskFilters(tasks,filters,today) {
  let result=[...tasks];
  if(filters.status==="open")result=result.filter(task=>task.status==="todo");
  if(filters.status==="in_progress")result=result.filter(task=>task.status==="in_progress");
  if(filters.status==="delayed")result=result.filter(task=>isOverdue(task,today));
  if(filters.status==="completed")result=result.filter(task=>task.status==="done");
  if(filters.status==="urgent")result=result.filter(task=>isOpen(task)&&(task.priority==="urgent"||isDueSoon(task,today)));
  if(filters.priority!=="all")result=result.filter(task=>task.priority===filters.priority);
  return result;
}

/** Dashboard summary counts use the date-scoped dataset and stay stable during status filtering. */
export function getOverviewMetrics(tasks,today) {
  const completed=tasks.filter(task=>task.status==="done").length;
  const open=tasks.filter(task=>task.status==="todo");
  const inProgress=tasks.filter(task=>task.status==="in_progress");
  const active=tasks.filter(isOpen);
  const delayed=active.filter(task=>isOverdue(task,today)).length;
  const urgent=active.filter(task=>task.priority==="urgent"||isDueSoon(task,today)).length;
  return {
    total:tasks.length,
    open:open.length,
    inProgress:inProgress.length,
    completed,
    urgent,
    delayed,
    progress:tasks.length?Math.round(completed/tasks.length*100):0
  };
}


/** Apply the business Status filter, including Delayed as a deadline-derived state. */
export function applyBusinessTaskStatusFilter(tasks,status,today) {
  const source=Array.isArray(tasks)?tasks:[];
  if(!status)return [...source];
  if(status==="delayed")return source.filter(task=>isOverdue(task,today));
  if(status==="urgent")return source.filter(task=>isOpen(task)&&(task.priority==="urgent"||isDueSoon(task,today)));
  return source.filter(task=>task.status===status);
}
