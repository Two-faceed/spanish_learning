import { describe, expect, it } from "vitest";
import {
  CEFR_LEVEL_CHECK_QUESTIONS,
  estimateCefrFromScore,
  estimateMonthlyCost,
} from "@/lib/telemetry/cost-meter";
import {
  buildActivityHistoryByDate,
  buildWeekSlice,
} from "@/lib/journey/activity-history";

describe("Phase 5.4 — Progress Dashboard, CEFR Estimate & Monthly Cost Meter", () => {
  it("builds weekly streak and browsable past-week lesson history ignoring empty sessions", () => {
    const history = buildActivityHistoryByDate({
      todayStr: "2026-12-08", // Tuesday
      sessions: [
        // Auto-initialized empty session today (0 activity) must NOT count as studied
        {
          date: "2026-12-08",
          minutes: 0,
          new_count: 0,
          review_count: 0,
          xp: 0,
          goal_met: false,
          streak: 1,
          extra_batches: 0,
        },
        // Yesterday (Monday) studied vocab
        {
          date: "2026-12-07",
          minutes: 18,
          new_count: 10,
          review_count: 25,
          xp: 45,
          goal_met: true,
          streak: 2,
          extra_batches: 0,
        },
        // Sunday studied + finished lesson
        {
          date: "2026-12-06",
          minutes: 30,
          new_count: 10,
          review_count: 32,
          xp: 72,
          goal_met: true,
          streak: 1,
          extra_batches: 0,
        },
      ],
      lessons: [
        {
          id: "w1-d4",
          week: 1,
          day: 4,
          city: "Madrid",
          topic: "Indefinite Articles (un, una)",
          explanation: "",
          examples: [],
          new_words: [],
          exercises: [],
          completed_at: "2026-12-06T19:20:00.000Z",
          score: 88,
        },
      ],
    });

    // Consecutive streak keeps yesterday + Sunday = 2 even before today starts
    expect(history.currentStreak).toBe(2);
    expect(history.totalActiveDays).toBe(2);
    expect(history.completedLessonsChronological).toHaveLength(1);
    expect(history.completedLessonsChronological[0].id).toBe("w1-d4");

    // Current week (Mon Dec 7 - Sun Dec 13): 1 studied day, 0 classes
    const thisWeek = buildWeekSlice({
      todayStr: "2026-12-08",
      weekOffset: 0,
      byDate: history.byDate,
    });
    expect(thisWeek.weekLabel).toBe("This Week");
    expect(thisWeek.studiedDaysCount).toBe(1);
    expect(thisWeek.classesCount).toBe(0);
    expect(thisWeek.days[0].activity.studied).toBe(true); // Monday Dec 7
    expect(thisWeek.days[1].activity.studied).toBe(false); // Tuesday Dec 8

    // Previous week (Mon Nov 30 - Sun Dec 6): 1 studied day, 1 class on Sunday
    const prevWeek = buildWeekSlice({
      todayStr: "2026-12-08",
      weekOffset: -1,
      byDate: history.byDate,
    });
    expect(prevWeek.studiedDaysCount).toBe(1);
    expect(prevWeek.classesCount).toBe(1);
    expect(prevWeek.days[6].activity.lessons[0].id).toBe("w1-d4");
  });
  it("estimates CEFR level accurately across score bands", () => {
    expect(CEFR_LEVEL_CHECK_QUESTIONS).toHaveLength(8);
    expect(estimateCefrFromScore(8, 8).cefr).toBe("B1");
    expect(estimateCefrFromScore(6, 8).cefr).toBe("A2+");
    expect(estimateCefrFromScore(5, 8).cefr).toBe("A2");
    expect(estimateCefrFromScore(4, 8).cefr).toBe("A1+");
    expect(estimateCefrFromScore(2, 8).cefr).toBe("A1");
    expect(estimateCefrFromScore(0, 8).cefr).toBe("Pre-A1");
  });

  it("calculates monthly cost under the $30 hard cap with $20 warning threshold", () => {
    const safe = estimateMonthlyCost({
      monthKey: "2026-11",
      voiceMinutesThisMonth: 120, // ~$2.76
      pronAttemptsThisMonth: 50, // under 5h free tier -> $0
      aiLessonsAndChatsThisMonth: 100, // ~$0.80
    });
    expect(safe.totalUsd).toBeLessThan(10);
    expect(safe.status).toBe("safe");

    const warn = estimateMonthlyCost({
      monthKey: "2026-11",
      voiceMinutesThisMonth: 950, // ~$21.85
      pronAttemptsThisMonth: 50,
      aiLessonsAndChatsThisMonth: 100,
    });
    expect(warn.totalUsd).toBeGreaterThanOrEqual(20);
    expect(warn.status).toBe("warning");
  });
});
