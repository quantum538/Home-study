import React, { useEffect, useRef, useState } from 'react';
import { FileDown, FileText, LoaderCircle, Search, Trash2 } from 'lucide-react';
import type { RouteSearch } from '../components/AppShell';
import { MarkdownWithMath } from '../components/MarkdownWithMath';
import { useToast } from '../components/Toast';
import { downloadStudyPdf, downloadStudyText } from '../lib/pdf';
import { useStudy } from '../lib/store';
import { DEFAULT_SUBJECT, O_LEVEL_SUBJECTS } from '../lib/subjects';

interface NotesPageProps {
  initialSearch?: RouteSearch;
}

export function NotesPage({ initialSearch }: NotesPageProps) {
  const toast = useToast();
  const { studyNotes, loadingData, addStudyNote, deleteStudyNote } = useStudy();

  const [concept, setConcept] = useState(initialSearch?.concept || '');
  const [subject, setSubject] = useState<string>(initialSearch?.subject || DEFAULT_SUBJECT);
  const [busy, setBusy] = useState(false);
  const lastHandledConceptRef = useRef<string | undefined>(undefined);

  const generateNotes = async (targetConcept = concept, targetSubject = subject) => {
    const clean = targetConcept.trim();
    if (!clean) {
      toast.error('Type the concept you need notes for.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/notes/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concept: clean, subject: targetSubject }),
      });
      const data = await res.json();
      if (!res.ok || !data.note) {
        throw new Error(data.error || 'Notes could not be generated.');
      }
      await addStudyNote({
        title: data.note.title,
        concept: data.note.concept,
        subject: data.note.subject,
        content: data.note.content,
      });
      toast.success('Notes ready', 'Saved to your notes library.');
    } catch (err) {
      toast.error(
        'Notes could not be found just now',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialSearch?.concept && lastHandledConceptRef.current !== initialSearch.concept) {
      lastHandledConceptRef.current = initialSearch.concept;
      const targetSubject = initialSearch.subject || DEFAULT_SUBJECT;
      setConcept(initialSearch.concept);
      setSubject(targetSubject);
      void generateNotes(initialSearch.concept, targetSubject);
    }
  }, [initialSearch?.concept, initialSearch?.subject]);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-[12px] font-medium text-muted-foreground">Study notes</p>
        <h1 className="mt-1.5 font-display text-[28px] font-semibold leading-tight tracking-tight text-foreground sm:text-[34px]">
          Notes for any concept, ready to keep
        </h1>
        <p className="mt-1.5 max-w-xl text-[13.5px] leading-relaxed text-muted-foreground">
          Type a concept and Home Study writes clear revision notes in plain words. Download them
          as a PDF and study offline.
        </p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void generateNotes();
        }}
        className="rounded-2xl border border-border/80 bg-card p-4 shadow-soft"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={concept}
            onChange={(e) => setConcept(e.target.value)}
            placeholder="e.g. acids, bases and salts"
            className="h-11 flex-1 rounded-xl border border-border bg-background px-3.5 text-[13.5px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          <select
            aria-label="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="h-11 rounded-xl border border-border bg-background px-3 text-[13px] font-medium text-foreground sm:w-[200px] focus:border-primary focus:outline-none"
          >
            {O_LEVEL_SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
          >
            {busy ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>Find notes</span>
          </button>
        </div>
      </form>

      {busy && (
        <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-soft">
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <LoaderCircle className="h-4 w-4 animate-spin text-primary" />
            <span>Gathering notes and writing them out…</span>
          </div>
          <div className="mt-4 space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-3 animate-pulse rounded bg-secondary/70"
                style={{ width: `${92 - i * 14}%` }}
              />
            ))}
          </div>
        </div>
      )}

      {!loadingData && studyNotes.length === 0 && !busy && (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-14 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary">
            <FileText className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <h2 className="mt-4 font-display text-[19px] font-semibold text-foreground">
            No notes yet
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-muted-foreground">
            Search a concept above. Every set of notes you make stays here so you can download it
            again anytime.
          </p>
        </div>
      )}

      {studyNotes.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground">
            Your notes
          </h2>
          {studyNotes.map((note) => (
            <article
              key={note.id}
              className="rounded-2xl border border-border/80 bg-card p-5 shadow-soft sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-muted-foreground">
                    {note.subject || 'Study notes'}
                  </p>
                  <h3 className="mt-1 font-display text-[20px] font-semibold leading-snug tracking-tight text-foreground">
                    {note.title}
                  </h3>
                  {note.concept && note.concept !== note.title && (
                    <p className="mt-0.5 text-[12px] text-muted-foreground">on {note.concept}</p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      downloadStudyPdf({
                        title: note.title,
                        subtitle: `${note.subject} · study notes from Home Study`,
                        body: note.content,
                        filename: note.title,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[12px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadStudyText({
                        filename: note.title,
                        content: `${note.title}\n\n${note.content}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    <span>Text</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteStudyNote(note.id)}
                    aria-label="Delete notes"
                    className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <MarkdownWithMath
                content={note.content}
                className="mt-4 border-t border-border/60 pt-4 text-[13.5px]"
              />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
