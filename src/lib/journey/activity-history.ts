import {
  CardRecord,
  LessonRecord,
  PronunciationAttemptRecord,
  ReviewLogRecord,
  SessionRecord,
} from "@/types/database";

export interface CompletedLessonSummary {
  id: string;
  week: number;
  day: number;
  topic: string;
  score: number | null;
  completedDate: string; // YYYY-MM-DD
}

export interface DayActivitySummary {
  date: string; // YYYY-MM-DD
  studied: boolean;
  minutes: number;
  reviews: number;
  newWords: number;
  xp: number;
  lessons: CompletedLessonSummary[];
}

export interface WeekDayCell {
  date: string; // YYYY-MM-DD
  dayLetter: string; // M T W T F S S
  dayOfMonth: number;
  shortLabel: string; // e.g. "Tue, Dec 8"
  isToday: boolean;
  isFuture: boolean;
  activity: DayActivitySummary;
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

function parseDateUtcNoon(dateStr: string): Date {
  return new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
}

function formatDateUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDaysUtc(dateStr: string, deltaDays: number): string {
  const d = parseDateUtcNoon(dateStr);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatDateUtc(d);
}

export function buildActivityHistoryByDate(params: {
  sessions: SessionRecord[];
  lessons: LessonRecord[];
  cards?: Pick<CardRecord, "reps" | "last_review">[];
  reviewLogs?: Pick<ReviewLogRecord, "reviewed_at">[];
  pronAttempts?: Pick<PronunciationAttemptRecord, "created_at">[];
  todayStr: string;
}): {
  byDate: Map<string, DayActivitySummary>;
  completedLessonsChronological: CompletedLessonSummary[];
  currentStreak: number;
  totalActiveDays: number;
  earliestDate: string;
} {
  const byDate = new Map<string, DayActivitySummary>();
  let earliestDate = params.todayStr;

  const ensureDay = (dateKey: string): DayActivitySummary => {
    if (dateKey < earliestDate) earliestDate = dateKey;
    const existing = byDate.get(dateKey);
    if (existing) return existing;
    const fresh: DayActivitySummary = {
      date: dateKey,
      studied: false,
      minutes: 0,
      reviews: 0,
      newWords: 0,
      xp: 0,
      lessons: [],
    };
    byDate.set(dateKey, fresh);
    return fresh;
  };

  // 1. Sessions (ignore auto-initialized empty 0-activity rows)
  for (const s of params.sessions) {
    if (!s.date) continue;
    const dateKey = s.date.slice(0, 10);
    const hasRealActivity =
      s.review_count > 0 || s.new_count > 0 || s.xp > 0 || s.minutes > 0;
    if (!hasRealActivity) continue;
    const entry = ensureDay(dateKey);
    entry.studied = true;
    entry.minutes = Math.max(entry.minutes, s.minutes);
    entry.reviews = Math.max(entry.reviews, s.review_count);
    entry.newWords = Math.max(entry.newWords, s.new_count);
    entry.xp = Math.max(entry.xp, s.xp);
  }

  // 2. Review logs (fallback review counts for past dates)
  if (params.reviewLogs) {
    const logCounts = new Map<string, number>();
    for (const log of params.reviewLogs) {
      if (!log.reviewed_at) continue;
      const dateKey = log.reviewed_at.slice(0, 10);
      logCounts.set(dateKey, (logCounts.get(dateKey) ?? 0) + 1);
    }
    for (const [dateKey, count] of logCounts.entries()) {
      const entry = ensureDay(dateKey);
      entry.studied = true;
      entry.reviews = Math.max(entry.reviews, count);
    }
  }

  // 3. Reviewed cards last_review timestamp (cloud-synced fallback on mobile)
  if (params.cards) {
    const cardCounts = new Map<string, number>();
    for (const c of params.cards) {
      if (c.reps > 0 && c.last_review) {
        const dateKey = c.last_review.slice(0, 10);
        cardCounts.set(dateKey, (cardCounts.get(dateKey) ?? 0) + 1);
      }
    }
    for (const [dateKey, count] of cardCounts.entries()) {
      const entry = ensureDay(dateKey);
      entry.studied = true;
      if (entry.reviews === 0) entry.reviews = count;
    }
  }

  // 4. Pronunciation attempts
  if (params.pronAttempts) {
    for (const a of params.pronAttempts) {
      if (!a.created_at) continue;
      const dateKey = a.created_at.slice(0, 10);
      const entry = ensureDay(dateKey);
      entry.studied = true;
    }
  }

  // 5. Completed grammar lessons
  const completedLessonsChronological: CompletedLessonSummary[] = [];
  for (const l of params.lessons) {
    if (!l.completed_at) continue;
    const dateKey = l.completed_at.slice(0, 10);
    const summary: CompletedLessonSummary = {
      id: l.id,
      week: l.week,
      day: l.day,
      topic: l.topic,
      score: typeof l.score === "number" ? Math.round(l.score) : null,
      completedDate: dateKey,
    };
    completedLessonsChronological.push(summary);
    const entry = ensureDay(dateKey);
    entry.studied = true;
    entry.lessons.push(summary);
  }

  completedLessonsChronological.sort((a, b) => {
    if (a.completedDate !== b.completedDate) {
      return b.completedDate.localeCompare(a.completedDate);
    }
    if (a.week !== b.week) return b.week - a.week;
    return b.day - a.day;
  });

  for (const entry of byDate.values()) {
    entry.lessons.sort((a, b) => a.week - b.week || a.day - b.day);
  }

  // Compute consecutive active-day streak ending today (or yesterday if today hasn't started yet)
  const isStudiedOn = (dStr: string) => Boolean(byDate.get(dStr)?.studied);
  let streak = 0;
  let cursor = isStudiedOn(params.todayStr)
    ? params.todayStr
    : addDaysUtc(params.todayStr, -1);

  while (isStudiedOn(cursor)) {
    streak++;
    cursor = addDaysUtc(cursor, -1);
  }

  let totalActiveDays = 0;
  for (const entry of byDate.values()) {
    if (entry.studied) totalActiveDays++;
  }

  return {
    byDate,
    completedLessonsChronological,
    currentStreak: streak,
    totalActiveDays,
    earliestDate,
  };
}

export function buildWeekSlice(params: {
  todayStr: string;
  weekOffset: number; // 0 = This Week, -1 = Last Week, ...
  byDate: Map<string, DayActivitySummary>;
}): {
  weekLabel: string;
  days: WeekDayCell[];
  studiedDaysCount: number;
  classesCount: number;
} {
  const todayDate = parseDateUtcNoon(params.todayStr);
  const dow = todayDate.getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMonday = (dow + 6) % 7;

  const mondayDate = new Date(todayDate);
  mondayDate.setUTCDate(
    todayDate.getUTCDate() - offsetFromMonday + params.weekOffset * 7
  );

  const days: WeekDayCell[] = [];
  let studiedDaysCount = 0;
  let classesCount = 0;

  for (let i = 0; i < 7; i++) {
    const cellDate = new Date(mondayDate);
    cellDate.setUTCDate(mondayDate.getUTCDate() + i);
    const dateKey = formatDateUtc(cellDate);
    const monthShort = MONTH_NAMES[cellDate.getUTCMonth()];
    const dayNum = cellDate.getUTCDate();
    const activity = params.byDate.get(dateKey) ?? {
      date: dateKey,
      studied: false,
      minutes: 0,
      reviews: 0,
      newWords: 0,
      xp: 0,
      lessons: [],
    };

    if (activity.studied) studiedDaysCount++;
    classesCount += activity.lessons.length;

    days.push({
      date: dateKey,
      dayLetter: DAY_LETTERS[i],
      dayOfMonth: dayNum,
      shortLabel: `${WEEKDAY_NAMES[i]}, ${monthShort} ${dayNum}`,
      isToday: dateKey === params.todayStr,
      isFuture: dateKey > params.todayStr,
      activity,
    });
  }

  let weekLabel = "This Week";
  if (params.weekOffset !== 0) {
    const first = parseDateUtcNoon(days[0].date);
    const last = parseDateUtcNoon(days[6].date);
    const m1 = MONTH_NAMES[first.getUTCMonth()];
    const m2 = MONTH_NAMES[last.getUTCMonth()];
    weekLabel =
      m1 === m2
        ? `${m1} ${first.getUTCDate()} – ${last.getUTCDate()}`
        : `${m1} ${first.getUTCDate()} – ${m2} ${last.getUTCDate()}`;
  }

  return {
    weekLabel,
    days,
    studiedDaysCount,
    classesCount,
  };
}

export function formatShortMonthDay(dateStr: string): string {
  const d = parseDateUtcNoon(dateStr);
  return `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
