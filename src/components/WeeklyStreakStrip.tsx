"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import {
  buildActivityHistoryByDate,
  buildWeekSlice,
  formatShortMonthDay,
} from "@/lib/journey/activity-history";
import {
  CardRecord,
  LessonRecord,
  PronunciationAttemptRecord,
  ReviewLogRecord,
  SessionRecord,
} from "@/types/database";

interface WeeklyStreakStripProps {
  todayStr: string;
  sessions: SessionRecord[];
  lessons: LessonRecord[];
  cards: Pick<CardRecord, "reps" | "last_review">[];
  reviewLogs: Pick<ReviewLogRecord, "reviewed_at">[];
  pronAttempts: Pick<PronunciationAttemptRecord, "created_at">[];
}

export function WeeklyStreakStrip({
  todayStr,
  sessions,
  lessons,
  cards,
  reviewLogs,
  pronAttempts,
}: WeeklyStreakStripProps) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);
  const [showAllClasses, setShowAllClasses] = useState(false);

  const history = useMemo(
    () =>
      buildActivityHistoryByDate({
        sessions,
        lessons,
        cards,
        reviewLogs,
        pronAttempts,
        todayStr,
      }),
    [sessions, lessons, cards, reviewLogs, pronAttempts, todayStr]
  );

  const weekSlice = useMemo(
    () =>
      buildWeekSlice({
        todayStr,
        weekOffset,
        byDate: history.byDate,
      }),
    [todayStr, weekOffset, history.byDate]
  );

  const inspectedCell = useMemo(
    () =>
      inspectedDate
        ? weekSlice.days.find((d) => d.date === inspectedDate) ?? null
        : null,
    [inspectedDate, weekSlice.days]
  );

  const handleChangeWeek = (delta: number) => {
    const next = weekOffset + delta;
    if (next > 0 || next < -52) return;
    setWeekOffset(next);
    setInspectedDate(null);
  };

  return (
    <section className="rounded-[26px] bg-[#181A1F] border border-white/[0.08] p-3.5 space-y-3 shadow-[0_12px_32px_rgba(0,0,0,0.35)]">
      {/* Top Row: Streak Pill + Week Summary + < This Week > Arrows */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FF4F17]/15 border border-[#FF4F17]/35 text-[11px] font-extrabold text-[#FF4F17] shrink-0">
            <span>🔥</span>
            <span>
              {history.currentStreak}-Day Streak
            </span>
          </span>
          <span className="text-[11px] font-bold text-[#FF4F17] truncate">
            {weekSlice.studiedDaysCount} / 7 days · {weekSlice.classesCount}{" "}
            {weekSlice.classesCount === 1 ? "class" : "classes"}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => handleChangeWeek(-1)}
            disabled={weekOffset <= -52}
            aria-label="Previous week"
            className="w-6 h-6 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200 disabled:opacity-30 transition cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-extrabold text-zinc-100 px-1 min-w-[68px] text-center">
            {weekSlice.weekLabel}
          </span>
          <button
            type="button"
            onClick={() => handleChangeWeek(1)}
            disabled={weekOffset >= 0}
            aria-label="Next week"
            className="w-6 h-6 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200 disabled:opacity-30 transition cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 7 Mon–Sun Day Cards */}
      <div className="grid grid-cols-7 gap-1.5">
        {weekSlice.days.map((day) => {
          const studied = day.activity.studied;
          const hasLesson = day.activity.lessons.length > 0;
          const isHighlighted = inspectedDate
            ? inspectedDate === day.date
            : day.isToday;

          return (
            <button
              key={day.date}
              type="button"
              onClick={() =>
                setInspectedDate((prev) =>
                  prev === day.date ? null : day.date
                )
              }
              className={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1 border transition cursor-pointer ${
                isHighlighted
                  ? "bg-[#FF4F17]/20 border-[#FF4F17]"
                  : studied
                    ? "bg-[#10B981]/10 border-white/[0.07] hover:border-white/20"
                    : "bg-white/[0.025] border-white/[0.05] hover:border-white/15"
              }`}
            >
              <span
                className={`text-[11px] font-extrabold ${
                  day.isToday ? "text-white" : "text-zinc-400"
                }`}
              >
                {day.dayLetter}
              </span>

              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-extrabold transition ${
                  studied
                    ? "bg-[#10B981] text-[#052E16]"
                    : day.isFuture
                      ? "bg-white/[0.04] text-zinc-600"
                      : "bg-white/[0.07] text-zinc-400"
                }`}
              >
                {studied ? (
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                ) : (
                  day.dayOfMonth
                )}
              </span>

              <span className="h-3.5 text-[11px] leading-none flex items-center justify-center">
                {hasLesson ? (
                  "🎓"
                ) : studied ? (
                  <span className="text-zinc-300 font-black">•</span>
                ) : (
                  ""
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Optional compact 1-line day detail when user taps a day */}
      {inspectedCell && (
        <div className="rounded-xl bg-[#121418] border border-white/[0.07] px-3 py-2 text-[11px] flex items-center justify-between gap-2">
          <div className="min-w-0 truncate text-zinc-200">
            <span className="font-extrabold text-white">
              {inspectedCell.shortLabel}
              {inspectedCell.isToday ? " (Today)" : ""}:
            </span>{" "}
            {!inspectedCell.activity.studied ? (
              <span className="text-zinc-500">
                {inspectedCell.isFuture ? "Upcoming" : "Rest day"}
              </span>
            ) : (
              <span>
                {[
                  inspectedCell.activity.reviews > 0
                    ? `${inspectedCell.activity.reviews} reviews`
                    : null,
                  inspectedCell.activity.newWords > 0
                    ? `+${inspectedCell.activity.newWords} new`
                    : null,
                  inspectedCell.activity.lessons.length > 0
                    ? `🎓 ${inspectedCell.activity.lessons
                        .map((l) => `W${l.week}·D${l.day}`)
                        .join(", ")}`
                    : null,
                  inspectedCell.activity.minutes > 0
                    ? `${inspectedCell.activity.minutes}m`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Active study session"}
              </span>
            )}
          </div>
          {inspectedCell.activity.xp > 0 && (
            <span className="shrink-0 font-extrabold text-[#10B981]">
              +{inspectedCell.activity.xp} XP
            </span>
          )}
        </div>
      )}

      {/* Bottom Legend + All History Toggle */}
      <div className="flex items-center justify-between pt-2 border-t border-white/[0.07] text-[11px]">
        <div className="flex items-center gap-3 text-zinc-400 font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] inline-block" />
            <span>Studied</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span>🎓</span>
            <span>Grammar Class</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowAllClasses((prev) => !prev)}
          className="font-extrabold text-[#FF4F17] hover:underline cursor-pointer"
        >
          {showAllClasses ? "Hide History" : "All History »"}
        </button>
      </div>

      {/* Collapsible Completed Classes & Study History Drawer */}
      {showAllClasses && (
        <div className="rounded-2xl bg-[#121418] border border-white/[0.07] p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-extrabold text-zinc-200">
              {history.totalActiveDays} active days ·{" "}
              {history.completedLessonsChronological.length} classes finished
            </span>
            <Link
              href="/progress"
              className="font-extrabold text-[#FF4F17] hover:underline"
            >
              Charts »
            </Link>
          </div>

          {history.completedLessonsChronological.length === 0 ? (
            <p className="text-[11px] text-zinc-500">
              No completed grammar classes yet — finish a Tutor lesson to log it
              here.
            </p>
          ) : (
            <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
              {history.completedLessonsChronological.map((cls) => (
                <Link
                  key={cls.id}
                  href="/tutor"
                  className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] px-2.5 py-1.5 text-[11px] transition"
                >
                  <span className="font-bold text-zinc-100 truncate">
                    🎓 W{cls.week}·D{cls.day} {cls.topic.split("(")[0].trim()}
                  </span>
                  <span className="text-zinc-400 font-semibold shrink-0">
                    {formatShortMonthDay(cls.completedDate)}
                    {cls.score !== null ? ` · ${cls.score}%` : ""}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
