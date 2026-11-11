/**
 * Spreads new material until a deadline (E20). Reviews are not planned here: FSRS decides them;
 * the plan only reserves time for them.
 */
export interface PlanInput {
  today: Date;
  deadline: Date | null;
  /** Objectives not yet introduced. */
  remainingNew: number;
  dailyMinutes: number;
  /** 0 = Sunday … 6 = Saturday. */
  studyWeekdays: number[];
  minutesPerNew?: number;
  /** Share of each day kept for reviews. */
  reviewShare?: number;
  /** Days before the deadline with no new material, only consolidation. */
  bufferDays?: number;
}

export interface PlanDay {
  date: string;
  newCount: number;
}

export interface Plan {
  feasible: boolean;
  newPerDay: number;
  capacityPerDay: number;
  studyDays: number;
  finishDate: string | null;
  /** New objectives that do not fit before the deadline at this pace. */
  shortfall: number;
  days: PlanDay[];
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

export function planStudy(input: PlanInput): Plan {
  const minutesPerNew = input.minutesPerNew ?? 4;
  const capacity = Math.max(0, Math.floor((input.dailyMinutes * (1 - (input.reviewShare ?? 0.5))) / minutesPerNew));
  const weekdays = new Set(input.studyWeekdays.length ? input.studyWeekdays : [0, 1, 2, 3, 4, 5, 6]);
  const buffer = input.bufferDays ?? 2;

  const dates: Date[] = [];
  if (input.deadline) {
    const last = addDays(input.deadline, -buffer);
    for (let d = input.today; d.getTime() <= last.getTime(); d = addDays(d, 1)) if (weekdays.has(d.getUTCDay())) dates.push(d);
  } else if (capacity > 0) {
    // No deadline: go at full capacity for as long as it takes.
    for (let d = input.today, left = input.remainingNew; left > 0 && dates.length < 3650; d = addDays(d, 1)) {
      if (weekdays.has(d.getUTCDay())) (dates.push(d), (left -= capacity));
    }
  }

  const studyDays = dates.length;
  const needed = studyDays ? Math.ceil(input.remainingNew / studyDays) : input.remainingNew;
  const newPerDay = Math.min(capacity, input.deadline ? needed : capacity);
  const days: PlanDay[] = [];
  let left = input.remainingNew;
  for (const d of dates) {
    const n = Math.min(newPerDay, left);
    if (n > 0) days.push({ date: dayKey(d), newCount: n });
    left -= n;
  }
  return {
    feasible: left <= 0,
    newPerDay,
    capacityPerDay: capacity,
    studyDays,
    finishDate: days.length && left <= 0 ? days[days.length - 1]!.date : null,
    shortfall: Math.max(0, left),
    days,
  };
}
