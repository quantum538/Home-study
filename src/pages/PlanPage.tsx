import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Circle,
  LoaderCircle,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useToast } from '../components/Toast';
import { useStudy, type StudyPlanItem } from '../lib/store';
import {
  DEFAULT_SUBJECT,
  O_LEVEL_SUBJECTS,
  formatTime12,
  toIsoDate,
} from '../lib/subjects';

function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

interface DraftBlock {
  title: string;
  subject: string;
  startTime: string;
  durationMinutes: number;
  focusNote: string;
}

export function PlanPage() {
  const toast = useToast();
  const { planItems, loadingData, addPlanItems, updatePlanItem, deletePlanItem } = useStudy();

  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('default');
  const [editOpen, setEditOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<StudyPlanItem | null>(null);
  const [buildOpen, setBuildOpen] = useState(false);

  // Add/Edit form state
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<string>(DEFAULT_SUBJECT);
  const [planDate, setPlanDate] = useState(toIsoDate());
  const [startTime, setStartTime] = useState('17:00');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [focusNote, setFocusNote] = useState('');
  const [savingBlock, setSavingBlock] = useState(false);

  // Build My Day form state
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(['Biology', 'Mathematics']);
  const [dayStart, setDayStart] = useState('16:30');
  const [minutesAvail, setMinutesAvail] = useState('120');
  const [dayGoal, setDayGoal] = useState('');
  const [draftBlocks, setDraftBlocks] = useState<DraftBlock[]>([]);
  const [drafting, setDrafting] = useState(false);
  const [committing, setCommitting] = useState(false);

  useEffect(() => {
    setPerm(getNotificationPermission());
  }, []);

  useEffect(() => {
    if (!editOpen && !buildOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditOpen(false);
        setBuildOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editOpen, buildOpen]);

  const openAddModal = () => {
    setEditingItem(null);
    setTitle('');
    setSubject(DEFAULT_SUBJECT);
    setPlanDate(toIsoDate());
    setStartTime('17:00');
    setDurationMinutes(45);
    setFocusNote('');
    setEditOpen(true);
  };

  const openEditModal = (item: StudyPlanItem) => {
    setEditingItem(item);
    setTitle(item.title);
    setSubject(item.subject);
    setPlanDate(item.planDate);
    setStartTime(item.startTime);
    setDurationMinutes(item.durationMinutes);
    setFocusNote(item.focusNote || '');
    setEditOpen(true);
  };

  const handleSaveBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Enter a topic for this study block.');
      return;
    }
    setSavingBlock(true);
    try {
      if (editingItem) {
        await updatePlanItem(editingItem.id, {
          title: title.trim(),
          subject,
          planDate,
          startTime,
          durationMinutes: Number(durationMinutes) || 45,
          focusNote: focusNote.trim(),
        });
        toast.success('Study block updated');
      } else {
        await addPlanItems([
          {
            title: title.trim(),
            subject,
            planDate,
            startTime,
            durationMinutes: Number(durationMinutes) || 45,
            focusNote: focusNote.trim(),
            status: 'pending',
          },
        ]);
        toast.success('Added to your plan');
      }
      setEditOpen(false);
    } catch {
      toast.error('Could not save that study block.');
    } finally {
      setSavingBlock(false);
    }
  };

  const handleToggleSubject = (subj: string) => {
    setDraftBlocks([]);
    setSelectedSubjects((prev) =>
      prev.includes(subj)
        ? prev.filter((s) => s !== subj)
        : prev.length >= 4
          ? prev
          : [...prev, subj],
    );
  };

  const handleDraftPlan = async () => {
    if (!selectedSubjects.length) {
      toast.error('Choose at least one subject.');
      return;
    }
    setDrafting(true);
    try {
      const res = await fetch('/api/plan/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjects: selectedSubjects,
          startTime: dayStart,
          minutesAvailable: Number(minutesAvail),
          goal: dayGoal.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.blocks)) {
        throw new Error(data.error || 'Could not draft your day.');
      }
      setDraftBlocks(data.blocks);
    } catch (err) {
      toast.error(
        'A plan could not be built just now',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setDrafting(false);
    }
  };

  const handleCommitDraft = async () => {
    if (!draftBlocks.length) return;
    setCommitting(true);
    try {
      const today = toIsoDate();
      await addPlanItems(
        draftBlocks.map((b) => ({
          title: b.title,
          subject: b.subject,
          planDate: today,
          startTime: b.startTime,
          durationMinutes: b.durationMinutes,
          focusNote: b.focusNote,
          status: 'pending' as const,
        })),
      );
      setDraftBlocks([]);
      setBuildOpen(false);
      toast.success('Added to today', `${draftBlocks.length} study blocks scheduled.`);
    } catch {
      toast.error('Those blocks could not be added.');
    } finally {
      setCommitting(false);
    }
  };

  const today = toIsoDate();
  const tomorrow = toIsoDate(new Date(Date.now() + 864e5));

  const sections = useMemo(() => {
    const earlierItems = planItems.filter((i) => i.planDate < today && i.status !== 'done');
    const base = [
      ...(earlierItems.length > 0
        ? [
            {
              label: 'Earlier',
              empty: '',
              items: earlierItems,
            },
          ]
        : []),
      {
        label: 'Today',
        empty: 'Nothing planned for today yet.',
        items: planItems.filter((i) => i.planDate === today && i.status !== 'done'),
      },
      {
        label: 'Tomorrow',
        empty: 'No blocks for tomorrow.',
        items: planItems.filter((i) => i.planDate === tomorrow && i.status !== 'done'),
      },
      {
        label: 'Later',
        empty: 'Nothing further ahead.',
        items: planItems.filter((i) => i.planDate > tomorrow && i.status !== 'done'),
      },
      {
        label: 'Finished',
        empty: 'Nothing finished yet.',
        items: planItems.filter((i) => i.status === 'done'),
      },
    ];
    return base;
  }, [planItems, today, tomorrow]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-medium text-muted-foreground">Daily plan</p>
          <h1 className="mt-1.5 font-display text-[28px] font-semibold leading-tight tracking-tight text-foreground sm:text-[34px]">
            Your study plan
          </h1>
          <p className="mt-1.5 max-w-lg text-[13.5px] leading-relaxed text-muted-foreground">
            One study block at a time. Reminders notify you when study time begins.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setBuildOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-[13px] font-semibold text-foreground shadow-soft transition-colors hover:bg-secondary whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4 text-primary" />
            <span>Build my day</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-primary-foreground shadow-soft transition-colors hover:bg-primary/90 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
            <span>Add block</span>
          </button>
        </div>
      </header>

      {/* Reminders Banner */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-soft">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
          {perm === 'granted' ? (
            <Bell className="h-5 w-5" strokeWidth={1.8} />
          ) : (
            <BellOff className="h-5 w-5" strokeWidth={1.8} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold text-foreground">
            {perm === 'granted' ? 'Study reminders are on' : 'Study reminders are off'}
          </p>
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            {perm === 'granted'
              ? 'Keep Home Study open in a browser tab and it will alert you at study time.'
              : perm === 'unsupported'
                ? 'This browser cannot show system notifications. In-app reminders will still appear while open.'
                : 'Allow notifications so Home Study can remind you when a study block begins.'}
          </p>
        </div>
        {perm !== 'granted' && perm !== 'unsupported' && (
          <button
            type="button"
            onClick={async () => {
              try {
                const next = await Notification.requestPermission();
                setPerm(next);
                if (next === 'granted') {
                  toast.success('Reminders enabled');
                } else {
                  toast.error('Notifications were blocked by the browser.');
                }
              } catch {
                toast.error('Browser notifications are unavailable here.');
              }
            }}
            className="rounded-xl border border-border bg-background px-3.5 py-2 text-[12.5px] font-semibold text-foreground transition-colors hover:bg-secondary whitespace-nowrap"
          >
            Turn on
          </button>
        )}
      </div>

      {/* Sections */}
      {loadingData ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-secondary/70" />
          ))}
        </div>
      ) : (
        <div className="space-y-7">
          {sections.map((sec) => (
            <section key={sec.label}>
              <h2 className="mb-2.5 text-[12px] font-semibold tracking-[0.06em] text-muted-foreground">
                {sec.label}
              </h2>
              {sec.items.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border bg-card/50 px-4 py-5 text-[13px] text-muted-foreground">
                  {sec.empty}
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {sec.items.map((item) => {
                    const done = item.status === 'done';
                    return (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-soft"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              void updatePlanItem(item.id, {
                                status: done ? 'pending' : 'done',
                              })
                            }
                            aria-label={done ? 'Mark as pending' : 'Mark as finished'}
                            className="mt-0.5 shrink-0 text-primary"
                          >
                            {done ? (
                              <CheckCircle2 className="h-5 w-5" />
                            ) : (
                              <Circle className="h-5 w-5 text-muted-foreground hover:text-primary" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-[14px] font-semibold ${
                                done ? 'text-muted-foreground line-through' : 'text-foreground'
                              }`}
                            >
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-[12px] text-muted-foreground tabular-nums">
                              {item.subject} · {item.planDate} · {formatTime12(item.startTime)} ·{' '}
                              {item.durationMinutes} min
                            </p>
                            {item.focusNote && (
                              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                                {item.focusNote}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            aria-label="Edit block"
                            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deletePlanItem(item.id)}
                            aria-label="Delete block"
                            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-lift">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-semibold text-foreground">
                  {editingItem ? 'Edit study block' : 'Add a study block'}
                </h2>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Set a clear topic and time so you know exactly what to focus on.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveBlock(e)} className="mt-4 space-y-4">
              <div>
                <label htmlFor="plan-title" className="block text-[12.5px] font-medium text-foreground">
                  Topic
                </label>
                <input
                  id="plan-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Osmosis and active transport"
                  className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-[13.5px] text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plan-subject" className="block text-[12.5px] font-medium text-foreground">
                    Subject
                  </label>
                  <select
                    id="plan-subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-2.5 text-[13px] text-foreground focus:border-primary focus:outline-none"
                  >
                    {O_LEVEL_SUBJECTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="plan-date" className="block text-[12.5px] font-medium text-foreground">
                    Date
                  </label>
                  <input
                    id="plan-date"
                    type="date"
                    value={planDate}
                    onChange={(e) => setPlanDate(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-[13px] text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plan-time" className="block text-[12.5px] font-medium text-foreground">
                    Start time
                  </label>
                  <input
                    id="plan-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-[13px] text-foreground focus:border-primary focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="plan-mins" className="block text-[12.5px] font-medium text-foreground">
                    Minutes
                  </label>
                  <input
                    id="plan-mins"
                    type="number"
                    min={10}
                    max={240}
                    step={5}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-[13px] text-foreground tabular-nums focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="plan-note" className="block text-[12.5px] font-medium text-foreground">
                  What to cover (optional)
                </label>
                <textarea
                  id="plan-note"
                  rows={2}
                  value={focusNote}
                  onChange={(e) => setFocusNote(e.target.value)}
                  placeholder="Pages or exercises to finish"
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-[13px] font-medium text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBlock}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {savingBlock && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  <span>Save block</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Build My Day Modal */}
      {buildOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBuildOpen(false);
          }}
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-lift">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-semibold text-foreground">
                  Build my day
                </h2>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Choose up to 4 subjects and how much time you have. Home Study drafts a realistic
                  plan for today.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBuildOpen(false)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <p className="text-[12.5px] font-medium text-foreground">Subjects (max 4)</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {O_LEVEL_SUBJECTS.map((subj) => {
                    const selected = selectedSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => handleToggleSubject(subj)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="day-start" className="block text-[12.5px] font-medium text-foreground">
                    Start time
                  </label>
                  <input
                    id="day-start"
                    type="time"
                    value={dayStart}
                    onChange={(e) => {
                      setDayStart(e.target.value);
                      setDraftBlocks([]);
                    }}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-[13px] text-foreground"
                  />
                </div>
                <div>
                  <label htmlFor="day-avail" className="block text-[12.5px] font-medium text-foreground">
                    Time available
                  </label>
                  <select
                    id="day-avail"
                    value={minutesAvail}
                    onChange={(e) => {
                      setMinutesAvail(e.target.value);
                      setDraftBlocks([]);
                    }}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-2.5 text-[13px] text-foreground"
                  >
                    <option value="60">1 hour</option>
                    <option value="90">1 hour 30 minutes</option>
                    <option value="120">2 hours</option>
                    <option value="180">3 hours</option>
                    <option value="240">4 hours</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="day-goal" className="block text-[12.5px] font-medium text-foreground">
                  Goal for today (optional)
                </label>
                <input
                  id="day-goal"
                  type="text"
                  value={dayGoal}
                  onChange={(e) => {
                    setDayGoal(e.target.value);
                    setDraftBlocks([]);
                  }}
                  placeholder="e.g. Finish Biology transport revision questions"
                  className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-[13px] text-foreground"
                />
              </div>

              {draftBlocks.length > 0 && (
                <div className="rounded-xl border border-border bg-secondary/40 p-3.5">
                  <p className="mb-2 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground">
                    Draft plan
                  </p>
                  <ul className="space-y-2.5">
                    {draftBlocks.map((b, idx) => (
                      <li key={`${b.startTime}-${idx}`} className="flex gap-3">
                        <span className="w-12 shrink-0 font-mono text-[12px] text-muted-foreground tabular-nums">
                          {b.startTime}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-semibold text-foreground">{b.title}</p>
                          <p className="text-[11.5px] text-muted-foreground">
                            {b.subject} · {b.durationMinutes} min
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleDraftPlan()}
                  disabled={drafting}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-[13px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
                >
                  {drafting ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-primary" />
                  )}
                  <span>{draftBlocks.length ? 'Draft again' : 'Draft my plan'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCommitDraft()}
                  disabled={!draftBlocks.length || committing}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-45"
                >
                  {committing ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span>Add to today</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
