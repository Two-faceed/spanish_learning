"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronsRight,
  Clock,
  CloudDownload,
  CloudUpload,
  DollarSign,
  Download,
  Loader2,
  Palette,
  Upload,
  Volume2,
} from "lucide-react";
import { getOrInitSettings, offlineDb } from "@/lib/offline/db";
import {
  downloadBackupJsonFile,
  exportAllLocalData,
  FullBackupPayload,
  pullAllCloudDataChunked,
  pushAllLocalDataToCloudChunked,
  restoreAllLocalData,
} from "@/lib/offline/backup";
import { SettingsRecord } from "@/types/database";
import {
  getTtsEngine,
  playSpanishAudio,
  setPreferredTtsVoice,
  setTtsEngine,
  TtsEngineId,
} from "@/lib/audio/player";
import { syncPendingToServer } from "@/lib/offline/sync-manager";
import {
  APP_THEMES,
  AppThemeId,
  getAppTheme,
  setAppTheme,
  subscribeAppTheme,
} from "@/lib/theme";
import {
  estimateMonthlyCost,
  MonthlyCostBreakdown,
  readMonthlyVoiceMinutesFromStorage,
} from "@/lib/telemetry/cost-meter";

export default function SettingsPage() {
  const [settings, setSettings] = useState<SettingsRecord | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [cachedClipsCount, setCachedClipsCount] = useState(0);
  const [costMeter, setCostMeter] = useState<MonthlyCostBreakdown | null>(null);
  const [activeTheme, setActiveTheme] = useState<AppThemeId>("blaze");
  const [ttsEngine, setTtsEngineState] = useState<TtsEngineId>(
    "gemini-3.8-flash-tts"
  );
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    void getOrInitSettings().then((s) => {
      setSettings(s);
      setPreferredTtsVoice(s.voice);
    });
    if (offlineDb) {
      const monthPrefix = new Date().toISOString().slice(0, 7);
      void Promise.all([
        offlineDb.audio_blobs.count(),
        offlineDb.pron_attempts.toArray(),
        offlineDb.lessons.toArray(),
        offlineDb.errors.count(),
      ]).then(([clips, attempts, lessons, errCount]) => {
        setCachedClipsCount(clips);
        const pronThisMonth = attempts.filter((a) =>
          a.created_at.startsWith(monthPrefix)
        ).length;
        const lessonsThisMonth = lessons.filter(
          (l) => l.completed_at && l.completed_at.startsWith(monthPrefix)
        ).length;
        const voiceMin = readMonthlyVoiceMinutesFromStorage(monthPrefix);
        setCostMeter(
          estimateMonthlyCost({
            monthKey: monthPrefix,
            voiceMinutesThisMonth: voiceMin,
            pronAttemptsThisMonth: pronThisMonth,
            aiLessonsAndChatsThisMonth: lessonsThisMonth * 3 + errCount * 2,
          })
        );
      });
    }
    setActiveTheme(getAppTheme());
    setTtsEngineState(getTtsEngine());
    return subscribeAppTheme((t) => setActiveTheme(t));
  }, []);

  const handleSelectTtsEngine = (engine: TtsEngineId) => {
    setTtsEngineState(engine);
    setTtsEngine(engine);
  };

  const handleSelectTheme = (themeId: AppThemeId) => {
    setActiveTheme(themeId);
    setAppTheme(themeId);
  };

  const persistSettingsInstant = async (next: SettingsRecord) => {
    setSettings(next);
    if (!offlineDb) return;
    await offlineDb.settings.put(next);
    void fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings: next }),
    }).catch(() => {});
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offlineDb || !settings) return;
    await offlineDb.settings.put(settings);
    void fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings }),
    }).catch(() => {});
    void syncPendingToServer();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      const payload = await exportAllLocalData();
      downloadBackupJsonFile(payload);
      setBackupNotice({
        kind: "ok",
        text: `Exported ${payload.tables.notes.length.toLocaleString()} words, ${payload.tables.cards.length.toLocaleString()} cards & ${payload.tables.sessions.length} days.`,
      });
    } catch (err) {
      setBackupNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "Export failed.",
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackupFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FullBackupPayload;
      const stats = await restoreAllLocalData(parsed);
      setBackupNotice({
        kind: "ok",
        text: `Restored ${stats.notes.toLocaleString()} words, ${stats.cards.toLocaleString()} cards, ${stats.sessions} days & ${stats.lessons} lessons!`,
      });
    } catch (err) {
      setBackupNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not restore backup.",
      });
    } finally {
      setBackupBusy(false);
      e.target.value = "";
    }
  };

  const handlePushCloud = async () => {
    setBackupBusy(true);
    setBackupNotice({ kind: "ok", text: "Starting cloud upload..." });
    try {
      const { syncedCount, warnings } = await pushAllLocalDataToCloudChunked((label) =>
        setBackupNotice({ kind: "ok", text: label })
      );
      if (warnings.length > 0) {
        setBackupNotice({
          kind: "err",
          text: `Synced ${syncedCount.toLocaleString()} records with warning: ${warnings[0]}`,
        });
      } else {
        setBackupNotice({
          kind: "ok",
          text: `Pushed ${syncedCount.toLocaleString()} records to Supabase cloud!`,
        });
      }
    } catch (err) {
      setBackupNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "Cloud push failed.",
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handlePullCloud = async () => {
    setBackupBusy(true);
    setBackupNotice({ kind: "ok", text: "Connecting to Supabase cloud..." });
    try {
      const stats = await pullAllCloudDataChunked((label) =>
        setBackupNotice({ kind: "ok", text: label })
      );
      window.dispatchEvent(new Event("spanishx:cloud-synced"));
      const learnedCount = offlineDb
        ? new Set(
            (await offlineDb.cards.toArray())
              .filter((c) => c.reps > 0)
              .map((c) => c.note_id)
          ).size
        : 0;
      setBackupNotice({
        kind: "ok",
        text: `Pulled ${stats.notes.toLocaleString()} words (${learnedCount} learned), ${stats.cards.toLocaleString()} cards & ${stats.sessions} days from cloud!`,
      });
    } catch (err) {
      setBackupNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "Cloud pull failed.",
      });
    } finally {
      setBackupBusy(false);
    }
  };

  if (!settings) {
    return (
      <div className="p-6 text-center text-xs text-zinc-400">
        Loading settings...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="pt-1">
        <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#FF4F17]">
          SYSTEM · GUARDRAILS
        </div>
        <h1 className="font-display text-2xl font-extrabold text-white mt-0.5">
          Pace, Theme & Cost Control
        </h1>
        <p className="text-xs text-zinc-400 mt-0.5">
          Visual theme style, daily time budget, new-word ramp, and Madrid (<code className="font-mono">es-ES</code>) neural voice.
        </p>
      </div>

      {/* Sync & Backup (Transfer Progress Between Mac & Phone) */}
      <section className="rounded-[28px] bg-[#181A1F] border border-[#FF4F17]/30 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <CloudUpload className="w-4 h-4 text-[#FF4F17]" />
            <span>Sync &amp; Backup (Mac ↔ Phone)</span>
          </div>
          {backupBusy && (
            <Loader2 className="w-4 h-4 text-[#FF4F17] animate-spin" />
          )}
        </div>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Move your learned words, FSRS schedule, streak, lessons, and reading
          library between <code className="font-mono">localhost</code> and your
          phone via a 1-click JSON file or Supabase cloud sync.
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleExportBackup()}
            className="h-10 px-3 rounded-2xl bg-[#FF4F17] hover:bg-[#FF6230] text-black font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .json</span>
          </button>

          <label className="h-10 px-3 rounded-2xl bg-[#22252C] hover:bg-[#2B2F38] border border-white/10 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition">
            <Upload className="w-3.5 h-3.5 text-[#FF4F17]" />
            <span>Restore .json</span>
            <input
              type="file"
              accept=".json,application/json"
              disabled={backupBusy}
              onChange={(e) => void handleRestoreBackupFile(e)}
              className="hidden"
            />
          </label>

          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handlePushCloud()}
            className="h-10 px-3 rounded-2xl bg-[#121419] hover:bg-white/[0.06] border border-white/[0.08] text-zinc-200 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
          >
            <CloudUpload className="w-3.5 h-3.5 text-[#FF4F17]" />
            <span>Push to Cloud</span>
          </button>

          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handlePullCloud()}
            className="h-10 px-3 rounded-2xl bg-[#121419] hover:bg-white/[0.06] border border-white/[0.08] text-zinc-200 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
          >
            <CloudDownload className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pull from Cloud</span>
          </button>
        </div>

        {backupNotice && (
          <div
            className={`rounded-2xl px-3 py-2 text-xs font-bold border ${
              backupNotice.kind === "ok"
                ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                : "bg-rose-500/15 border-rose-500/35 text-rose-300"
            }`}
          >
            {backupNotice.text}
          </div>
        )}
      </section>

      {/* App Theme Style Selector (Carbon Blaze vs Future Violet) */}
      <section className="rounded-[28px] bg-[#181A1F] border border-white/[0.06] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Palette className="w-4 h-4 text-[#FF4F17]" />
            <span>App Theme Style</span>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Instant switch
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {APP_THEMES.map((themeOpt) => {
            const isSelected = activeTheme === themeOpt.id;
            return (
              <button
                key={themeOpt.id}
                type="button"
                onClick={() => handleSelectTheme(themeOpt.id)}
                className={`text-left rounded-2xl p-3 border transition-all ${
                  isSelected
                    ? "border-[#FF4F17] bg-white/[0.06] shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                    : "border-white/[0.07] bg-black/25 hover:border-white/20"
                }`}
              >
                {/* Mini Phone Screen Preview */}
                <div
                  className="h-16 rounded-xl p-2.5 flex flex-col justify-between border border-white/10 overflow-hidden relative"
                  style={{
                    background:
                      themeOpt.id === "violet"
                        ? "linear-gradient(145deg, #27174E 0%, #0D071B 100%)"
                        : "linear-gradient(145deg, #1E2028 0%, #0D0E11 100%)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center text-[8px] font-extrabold text-white shadow"
                      style={{
                        background:
                          themeOpt.id === "violet"
                            ? "linear-gradient(135deg, #B57BFF 0%, #7C3AED 100%)"
                            : "linear-gradient(135deg, #FF4F17 0%, #CC3200 100%)",
                      }}
                    >
                      ES
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded-full text-[8px] font-extrabold text-black"
                      style={{ backgroundColor: themeOpt.badgePreview }}
                    >
                      +4.3%
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div
                      className="h-2 flex-1 rounded-full"
                      style={{ backgroundColor: themeOpt.accentPreview }}
                    />
                    <div className="h-2 w-5 rounded-full bg-white/20" />
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-1">
                  <span className="font-display font-extrabold text-xs text-white">
                    {themeOpt.name}
                  </span>
                  {isSelected && (
                    <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-md bg-[#FF4F17] text-black">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                  {themeOpt.subtitle}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-[28px] bg-[#181A1F] border border-white/[0.06] p-5 space-y-4"
      >
        {/* Daily Time Budget */}
        <div className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Clock className="w-4 h-4 text-[#FF4F17]" />
            <span>Daily Study Time Budget</span>
          </label>
          <div className="grid grid-cols-3 gap-2">
            {([30, 60, 90] as const).map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() =>
                  setSettings({ ...settings, daily_minutes: mins })
                }
                className={`py-3 rounded-2xl font-display font-extrabold text-xs border transition ${
                  settings.daily_minutes === mins
                    ? "bg-[#FF4F17] text-black border-[#FF4F17] shadow-[0_6px_20px_rgba(255,79,23,0.3)]"
                    : "bg-[#121418] text-zinc-300 border-white/[0.06] hover:text-white"
                }`}
              >
                {mins} min
              </button>
            ))}
          </div>
          <p className="text-[11px] text-zinc-400">
            Scales daily blocks and caps new words if due reviews exceed your budget.
          </p>
        </div>

        {/* Daily New Words Quick Picker (Instant Save) */}
        <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-white">
              New Words Per Day
            </label>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF4F17]">
              {settings.weekly_increase === 0
                ? `${settings.new_words_start} / day · Fixed`
                : `Starts ${settings.new_words_start} (+${settings.weekly_increase}/wk)`}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {[5, 10, 15, 20, 30].map((count) => {
              const active =
                settings.new_words_start === count &&
                settings.weekly_increase === 0;
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() =>
                    void persistSettingsInstant({
                      ...settings,
                      new_words_start: count,
                      weekly_increase: 0,
                      new_words_max: Math.max(settings.new_words_max, count),
                    })
                  }
                  className={`py-2.5 rounded-2xl text-xs font-extrabold border transition ${
                    active
                      ? "bg-[#FF4F17] text-black border-[#FF4F17] shadow-[0_6px_20px_rgba(255,79,23,0.3)]"
                      : "bg-[#121418] text-zinc-300 border-white/[0.06] hover:text-white"
                  }`}
                >
                  {count}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-zinc-400">
                Custom:
              </span>
              <input
                type="number"
                min={5}
                max={50}
                value={settings.new_words_start}
                onChange={(e) => {
                  const val = Math.min(50, Math.max(5, Number(e.target.value) || 5));
                  void persistSettingsInstant({
                    ...settings,
                    new_words_start: val,
                    new_words_max: Math.max(settings.new_words_max, val),
                  });
                }}
                className="w-16 rounded-xl bg-[#121418] border border-white/10 text-white px-2.5 py-1.5 text-xs font-bold text-center"
              />
              <span className="text-[11px] text-zinc-500">words/day</span>
            </div>

            <button
              type="button"
              onClick={() =>
                void persistSettingsInstant({
                  ...settings,
                  weekly_increase: settings.weekly_increase > 0 ? 0 : 10,
                })
              }
              className={`px-3 py-1.5 rounded-full text-[10px] font-extrabold border transition ${
                settings.weekly_increase > 0
                  ? "bg-[#FF4F17]/20 border-[#FF4F17]/40 text-[#FF4F17]"
                  : "bg-[#121418] border-white/10 text-zinc-400 hover:text-white"
              }`}
            >
              {settings.weekly_increase > 0
                ? "Auto-ramp: +10/wk"
                : "Auto-ramp: Off"}
            </button>
          </div>
          <p className="text-[11px] text-zinc-400">
            Tap any number to save instantly across Mac &amp; phone. Stays fixed until you change it.
          </p>
        </div>

        {/* Course Start Date */}
        <div className="pt-2 border-t border-white/[0.06]">
          <label className="block text-xs font-bold text-white mb-1.5">
            12-Week Course Start Date
          </label>
          <input
            type="date"
            value={settings.start_date}
            onChange={(e) =>
              setSettings({ ...settings, start_date: e.target.value })
            }
            className="w-full rounded-2xl bg-[#121418] border border-white/10 text-white px-3.5 py-2.5 text-xs font-bold"
          />
        </div>

        {/* Spain (es-ES) Neural TTS Engine Selector (Engine 1 vs Engine 4) */}
        <div className="pt-2 border-t border-white/[0.06] space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-white">
              Madrid (<code className="font-mono">es-ES</code>) Neural TTS Engine
            </label>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF4F17]">
              Instant switch
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                {
                  id: "gemini-3.8-flash-tts" as const,
                  title: "Engine 1: Flash 3.8 HD",
                  subtitle: "Richest Madrid studio warmth",
                },
                {
                  id: "gemini-3.8-flash-lite-tts" as const,
                  title: "Engine 4: Flash-Lite 3.8",
                  subtitle: "Fastest response (~1.5s)",
                },
              ] as const
            ).map((eng) => {
              const active = ttsEngine === eng.id;
              return (
                <button
                  key={eng.id}
                  type="button"
                  onClick={() => handleSelectTtsEngine(eng.id)}
                  className={`text-left rounded-2xl p-3 border transition ${
                    active
                      ? "bg-[#FF4F17] text-black border-[#FF4F17] shadow-[0_6px_20px_rgba(255,79,23,0.3)]"
                      : "bg-[#121418] text-zinc-200 border-white/[0.08] hover:border-white/20"
                  }`}
                >
                  <div className="font-display font-extrabold text-xs">
                    {eng.title}
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 leading-snug ${
                      active ? "text-black/80 font-semibold" : "text-zinc-400"
                    }`}
                  >
                    {eng.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Spain (es-ES) Neural Voice Selector */}
        <div className="pt-2 border-t border-white/[0.06] space-y-2">
          <label className="block text-xs font-bold text-white">
            Spain Spanish (<code className="font-mono">es-ES</code>) Neural TTS Voice
          </label>
          <div className="flex items-center gap-2 w-full">
            <select
              value={settings.voice}
              onChange={(e) => {
                setSettings({ ...settings, voice: e.target.value });
                setPreferredTtsVoice(e.target.value);
              }}
              className="min-w-0 flex-1 h-11 rounded-2xl border border-white/10 bg-[#121418] text-white px-3 text-xs font-bold truncate"
            >
              <option value="es-ES-AlvaroNeural">
                Alvaro (Madrid Male · Warm)
              </option>
              <option value="es-ES-ElviraNeural">
                Elvira (Madrid Female · Crisp)
              </option>
              <option value="es-ES-ArnauNeural">
                Arnau (Spain Male · Deep)
              </option>
              <option value="es-ES-EstrellaNeural">
                Estrella (Spain Female · Expressive)
              </option>
            </select>
            <button
              type="button"
              onClick={() =>
                void playSpanishAudio({
                  text: "Hola, gracias por practicar cinco minutos en Madrid.",
                  audioSource: "es-ES TTS",
                  voice: settings.voice,
                  engine: ttsEngine,
                })
              }
              title="Preview voice"
              aria-label="Preview voice"
              className="shrink-0 w-11 h-11 rounded-2xl bg-[#22252C] hover:bg-[#FF4F17] text-[#FF4F17] hover:text-black border border-white/10 flex items-center justify-center transition"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Voice Minutes Cap */}
        <div className="pt-2 border-t border-white/[0.06]">
          <label className="block text-xs font-bold text-white mb-1.5">
            Daily Voice Roleplay Cap (Minutes / Day)
          </label>
          <input
            type="number"
            min={5}
            max={30}
            value={settings.voice_minutes_cap}
            onChange={(e) =>
              setSettings({
                ...settings,
                voice_minutes_cap: Math.min(
                  30,
                  Math.max(5, Number(e.target.value))
                ),
              })
            }
            className="w-full rounded-2xl bg-[#121418] border border-white/10 text-white px-3.5 py-2.5 text-xs font-bold"
          />
        </div>

        <button
          type="submit"
          className="w-full rounded-full bg-[#FF4F17] hover:bg-[#FF6230] text-black font-extrabold text-sm py-2 pl-6 pr-2 flex items-center justify-between shadow-[0_10px_30px_rgba(255,79,23,0.35)] transition"
        >
          <span>Save Configuration</span>
          <span className="w-10 h-10 rounded-full bg-[#0D0E11] text-[#FF4F17] flex items-center justify-center">
            <ChevronsRight className="w-5 h-5" />
          </span>
        </button>

        {savedNotice && (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 p-3 text-xs text-emerald-300 font-bold flex items-center justify-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>Configuration saved!</span>
          </div>
        )}
      </form>

      {/* Monthly Cost Meter Guardrail ($30/month hard cap) */}
      <section className="rounded-[28px] bg-[#181A1F] border border-white/[0.06] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <DollarSign className="w-4 h-4 text-[#FF4F17]" />
            <span>
              Monthly Cost Meter ({costMeter?.monthKey ?? "This Month"})
            </span>
          </div>
          <span
            className={`font-display text-sm font-extrabold ${
              costMeter?.status === "cap_reached"
                ? "text-rose-400"
                : costMeter?.status === "warning"
                  ? "text-amber-300"
                  : "text-emerald-400"
            }`}
          >
            ${(costMeter?.totalUsd ?? 0).toFixed(2)} / $30.00
          </span>
        </div>

        <div className="w-full h-2.5 bg-[#121418] rounded-full overflow-hidden border border-white/[0.05]">
          <div
            className={`h-full rounded-full transition-all ${
              costMeter?.status === "cap_reached"
                ? "bg-rose-500"
                : costMeter?.status === "warning"
                  ? "bg-amber-400"
                  : "bg-[#FF4F17]"
            }`}
            style={{ width: `${Math.max(3, costMeter?.pctOfCap ?? 3)}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
          <div className="rounded-xl bg-[#121418] p-2 border border-white/[0.05]">
            <div className="font-extrabold text-white">
              ${(costMeter?.voiceUsd ?? 0).toFixed(2)}
            </div>
            <div className="text-zinc-500">
              Voice ({costMeter?.voiceMinutesThisMonth ?? 0}m)
            </div>
          </div>
          <div className="rounded-xl bg-[#121418] p-2 border border-white/[0.05]">
            <div className="font-extrabold text-white">
              ${(costMeter?.geminiFlashUsd ?? 0).toFixed(2)}
            </div>
            <div className="text-zinc-500">Gemini Flash</div>
          </div>
          <div className="rounded-xl bg-[#121418] p-2 border border-white/[0.05]">
            <div className="font-extrabold text-emerald-400">
              ${(costMeter?.ttsUsd ?? 0).toFixed(2)}
            </div>
            <div className="text-zinc-500">
              TTS ({cachedClipsCount} cached)
            </div>
          </div>
        </div>

        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Alert at <strong className="text-white">$20/mo</strong> · Hard cap{" "}
          <strong className="text-white">$30/mo</strong>. Every{" "}
          <code className="font-mono">es-ES</code> TTS clip is cached permanently
          in IndexedDB, and voice roleplay is capped at{" "}
          <strong className="text-white">{settings.voice_minutes_cap} min/day</strong>.
        </p>
      </section>
    </div>
  );
}
