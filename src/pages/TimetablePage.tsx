import React, { useState } from 'react';
import { Clock, LoaderCircle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useToast } from '../components/Toast';
import { useStudy, type TimetableSlot } from '../lib/store';
import {
  DAY_NAMES,
  DEFAULT_SUBJECT,
  MON_SUN_ORDER,
  O_LEVEL_SUBJECTS,
  formatTime12,
} from '../lib/subjects';

export function TimetablePage() {
  const toast = useToast();
  const { timetableSlots, loadingData, upsertTimetableSlot, deleteTimetableSlot } = useStudy();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TimetableSlot | null>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<string>(DEFAULT_SUBJECT);
  const [day, setDay] = useState<number>(1);
  const [startTime, setStartTime] = useState('17:00');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [focusNote, setFocusNote] = useState('');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const todayDay = new Date().getDay();

  const openAdd = (targetDay: number) => {
    setEditing(null);
    setTitle('');
    setSubject(DEFAULT_SUBJECT);
    setDay(targetDay);
    setStartTime('17:00');
    setDurationMinutes(45);
    setFocusNote('');
    setModalOpen(true);
  };

  const openEdit = (slot: TimetableSlot) => {
    setEditing(slot);
    setTitle(slot.title);
    setSubject(slot.subject);
    setDay(slot.day);
    setStartTime(slot.startTime);
    setDurationMinutes(slot.durationMinutes);
    setFocusNote(slot.focusNote || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Enter the topic or activity for this weekly block.');
      return;
    }
    setSaving(true);
    try {
      await upsertTimetableSlot({
        id: editing?.id,
        title: title.trim(),
        subject,
        day: Number(day),
        startTime,
        durationMinutes: Number(durationMinutes) || 45,
        focusNote: focusNote.trim(),
        active: editing ? editing.active : true,
      });
      toast.success(editing ? 'Weekly block updated' : 'Weekly block added');
      setModalOpen(false);
    } catch {
      toast.error('Could not save weekly block.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-medium text-muted-foreground">Weekly routine</p>
          <h1 className="mt-1.5 font-display text-[28px] font-semibold leading-tight tracking-tight text-foreground sm:text-[34px]">
            Your study timetable
          </h1>
          <p className="mt-1.5 max-w-xl text-[13.5px] leading-relaxed text-muted-foreground">
            Blocks repeat every week on the day you choose and alert you when study time arrives.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openAdd(todayDay)}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-primary-foreground shadow-soft transition-colors hover:bg-primary/90 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" strokeWidth={2.2} />
          <span>Add weekly block</span>
        </button>
      </header>

      {loadingData ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-secondary/70" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {MON_SUN_ORDER.map((dayIdx) => {
            const slots = timetableSlots
              .filter((s) => Number(s.day) === dayIdx)
              .slice()
              .sort((a, b) => a.startTime.localeCompare(b.startTime));
            const isToday = dayIdx === todayDay;

            return (
              <section
                key={dayIdx}
                className={`flex flex-col rounded-2xl border bg-card p-4 shadow-soft ${
                  isToday ? 'border-primary/50 ring-1 ring-primary/15' : 'border-border/80'
                }`}
              >
                <header className="mb-3 flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-[15px] font-semibold tracking-tight text-foreground">
                    {DAY_NAMES[dayIdx]}
                  </h2>
                  {isToday && (
                    <span className="text-[11px] font-semibold text-primary">Today</span>
                  )}
                </header>

                {slots.length === 0 ? (
                  <p className="mb-3 rounded-xl border border-dashed border-border px-3 py-5 text-center text-[12px] text-muted-foreground">
                    Nothing yet
                  </p>
                ) : (
                  <ul className="mb-3 space-y-2">
                    {slots.map((slot) => (
                      <li
                        key={slot.id}
                        className="group rounded-xl border border-border/70 bg-background/70 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground tabular-nums">
                              <Clock className="h-3 w-3" />
                              <span>{formatTime12(slot.startTime)}</span>
                            </p>
                            <p className="mt-0.5 truncate text-[13px] font-semibold text-foreground">
                              {slot.title}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-muted-foreground tabular-nums">
                              {slot.subject} · {slot.durationMinutes} min
                            </p>
                          </div>

                          <div className="flex shrink-0 flex-col gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => openEdit(slot)}
                              aria-label="Edit weekly block"
                              className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteTimetableSlot(slot.id)}
                              aria-label="Delete weekly block"
                              className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {slot.focusNote && (
                          <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                            {slot.focusNote}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  onClick={() => openAdd(dayIdx)}
                  className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </section>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-lift">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-semibold text-foreground">
                  {editing ? 'Edit weekly block' : 'Add a weekly block'}
                </h2>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  It repeats every week and reminds you at the start time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
              <div>
                <label htmlFor="slot-title" className="block text-[12.5px] font-medium text-foreground">
                  Topic
                </label>
                <input
                  id="slot-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Quadratic equations revision"
                  className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-[13.5px] text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="slot-subject" className="block text-[12.5px] font-medium text-foreground">
                    Subject
                  </label>
                  <select
                    id="slot-subject"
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
                  <label htmlFor="slot-day" className="block text-[12.5px] font-medium text-foreground">
                    Day
                  </label>
                  <select
                    id="slot-day"
                    value={String(day)}
                    onChange={(e) => setDay(Number(e.target.value))}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-2.5 text-[13px] text-foreground focus:border-primary focus:outline-none"
                  >
                    {MON_SUN_ORDER.map((idx) => (
                      <option key={idx} value={String(idx)}>
                        {DAY_NAMES[idx]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="slot-time" className="block text-[12.5px] font-medium text-foreground">
                    Starts at
                  </label>
                  <input
                    id="slot-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-[13px] text-foreground focus:border-primary focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="slot-mins" className="block text-[12.5px] font-medium text-foreground">
                    Minutes
                  </label>
                  <input
                    id="slot-mins"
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
                <label htmlFor="slot-note" className="block text-[12.5px] font-medium text-foreground">
                  What to cover (optional)
                </label>
                <textarea
                  id="slot-note"
                  rows={2}
                  value={focusNote}
                  onChange={(e) => setFocusNote(e.target.value)}
                  placeholder="Exact topic or past paper section"
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-[13px] text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-[13px] font-medium text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  <span>Save slot</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
