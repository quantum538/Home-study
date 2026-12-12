import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  ClipboardList,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  LoaderCircle,
  Search,
} from 'lucide-react';
import type { RouteSearch } from '../components/AppShell';
import { MarkdownWithMath } from '../components/MarkdownWithMath';
import { useToast } from '../components/Toast';
import { downloadStudyPdf } from '../lib/pdf';
import { useStudy } from '../lib/store';
import { DEFAULT_SUBJECT, O_LEVEL_SUBJECTS } from '../lib/subjects';

interface ScenarioItem {
  title: string;
  scenario: string;
  scoringGuide: string;
}

interface GroundingSource {
  title: string;
  uri: string;
}

interface ScenariosPageProps {
  initialSearch?: RouteSearch;
}

export function ScenariosPage({ initialSearch }: ScenariosPageProps) {
  const toast = useToast();
  const { addStudyNote } = useStudy();

  const [topic, setTopic] = useState(initialSearch?.concept || initialSearch?.q || '');
  const [subject, setSubject] = useState<string>(initialSearch?.subject || DEFAULT_SUBJECT);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<ScenarioItem[]>([]);
  const [sources, setSources] = useState<GroundingSource[]>([]);
  const [searchNotice, setSearchNotice] = useState<string>('');
  const [searchedLabel, setSearchedLabel] = useState<{ topic: string; subject: string } | null>(
    null,
  );
  const [revealedGuides, setRevealedGuides] = useState<Record<number, boolean>>({});
  const lastHandledTopicRef = useRef<string | undefined>(undefined);

  const searchScenarios = async (targetTopic = topic, targetSubject = subject) => {
    const clean = targetTopic.trim();
    if (!clean) {
      toast.error('Enter a topic to search for scenario questions.');
      return;
    }

    setBusy(true);
    setItems([]);
    setSources([]);
    setSearchNotice('');
    setRevealedGuides({});
    try {
      const res = await fetch('/api/scenarios/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: clean, subject: targetSubject }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Scenario questions could not be gathered.');
      }
      const fetched: ScenarioItem[] = Array.isArray(data.items) ? data.items : [];
      setItems(fetched);
      setSources(Array.isArray(data.sources) ? data.sources : []);
      setSearchNotice(typeof data.searchNotice === 'string' ? data.searchNotice : '');
      setSearchedLabel({ topic: clean, subject: targetSubject });

      if (fetched.length === 0) {
        toast.error('No scenario questions found', 'Try a broader syllabus topic.');
      }
    } catch (err) {
      toast.error(
        'Scenario search failed',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const initialTopic = initialSearch?.concept || initialSearch?.q;
    if (initialTopic && lastHandledTopicRef.current !== initialTopic) {
      lastHandledTopicRef.current = initialTopic;
      const targetSubject = initialSearch?.subject || DEFAULT_SUBJECT;
      setTopic(initialTopic);
      setSubject(targetSubject);
      void searchScenarios(initialTopic, targetSubject);
    }
  }, [initialSearch?.concept, initialSearch?.q, initialSearch?.subject]);

  const toggleGuide = (idx: number) => {
    setRevealedGuides((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const buildPdfBody = (subset: ScenarioItem[], includeGuides: boolean) => {
    const sections = subset.map((item, index) => {
      const num = subset.length > 1 ? `Item ${index + 1}: ` : '';
      const parts = [`## ${num}${item.title}`, item.scenario.trim()];
      if (includeGuides && item.scoringGuide.trim()) {
        parts.push(`### Expected Response & Scoring Guide\n${item.scoringGuide.trim()}`);
      }
      return parts.join('\n\n');
    });

    if (sources.length > 0) {
      const sourceLines = sources.map((s) => `- ${s.title}: ${s.uri}`).join('\n');
      sections.push(`## Reference Sources\n${sourceLines}`);
    }

    return sections.join('\n\n---\n\n');
  };

  const handleDownloadAllPdf = (includeGuides: boolean) => {
    if (items.length === 0 || !searchedLabel) return;
    const suffix = includeGuides ? 'scenarios-with-guide' : 'scenarios-worksheet';
    downloadStudyPdf({
      title: `UNEB O-Level Scenario Questions: ${searchedLabel.topic}`,
      subtitle: `${searchedLabel.subject} · Uganda New Curriculum (NCDC / UCE)${includeGuides ? ' · Includes scoring guides' : ' · Practice worksheet'}`,
      body: buildPdfBody(items, includeGuides),
      filename: `uneb-${searchedLabel.subject}-${searchedLabel.topic}-${suffix}`,
    });
    toast.success(includeGuides ? 'Full PDF downloaded' : 'Worksheet PDF downloaded');
  };

  const handleDownloadSinglePdf = (item: ScenarioItem, index: number) => {
    if (!searchedLabel) return;
    downloadStudyPdf({
      title: item.title,
      subtitle: `${searchedLabel.subject} · UNEB New Curriculum Scenario Item ${index + 1}`,
      body: buildPdfBody([item], true),
      filename: `uneb-${searchedLabel.subject}-${item.title}`,
    });
    toast.success('Scenario PDF downloaded');
  };

  const handleSaveToNotes = async () => {
    if (items.length === 0 || !searchedLabel) return;
    await addStudyNote({
      title: `UNEB Scenarios: ${searchedLabel.topic}`,
      concept: searchedLabel.topic,
      subject: searchedLabel.subject,
      content: buildPdfBody(items, true),
    });
    toast.success('Saved to your Study notes library');
  };

  const allRevealed = items.length > 0 && items.every((_, i) => revealedGuides[i]);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-[12px] font-medium text-muted-foreground">UNEB scenarios</p>
        <h1 className="mt-1.5 font-display text-[28px] font-semibold leading-tight tracking-tight text-foreground sm:text-[34px]">
          UNEB new-curriculum scenario questions
        </h1>
        <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
          Searches the web via Google Search to gather competency-based UCE scenario items for any
          topic. Practise with scoring guides or download a clean PDF for offline study.
        </p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void searchScenarios();
        }}
        className="rounded-2xl border border-border/80 bg-card p-4 shadow-soft"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. osmosis in plants, quadratic equations, acids and bases"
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
            <span>Gather scenarios</span>
          </button>
        </div>
      </form>

      {busy && (
        <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-soft">
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <LoaderCircle className="h-4 w-4 animate-spin text-primary" />
            <span>Searching Google for UNEB new-curriculum scenario items…</span>
          </div>
          <div className="mt-4 space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-3 animate-pulse rounded bg-secondary/70"
                style={{ width: `${94 - i * 13}%` }}
              />
            ))}
          </div>
        </div>
      )}

      {!busy && items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-14 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary">
            <ClipboardList className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <h2 className="mt-4 font-display text-[19px] font-semibold text-foreground">
            Search a topic to gather scenarios
          </h2>
          <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-muted-foreground">
            Try “transport in plants”, “linear programming”, “rusting and corrosion”, or
            “electricity in the home”. Download the questions as a PDF worksheet or with full
            scoring guides.
          </p>
        </div>
      )}

      {!busy && items.length > 0 && searchedLabel && (
        <div className="space-y-4">
          {searchNotice && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-50/70 px-4 py-3 text-[12.5px] leading-relaxed text-amber-950">
              {searchNotice}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card px-5 py-3.5 shadow-soft">
            <div>
              <p className="text-[12px] font-medium text-muted-foreground">
                {searchedLabel.subject} · {items.length} scenario item{items.length > 1 ? 's' : ''}
              </p>
              <p className="font-display text-[16px] font-semibold text-foreground">
                {searchedLabel.topic}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next: Record<number, boolean> = {};
                  items.forEach((_, idx) => {
                    next[idx] = !allRevealed;
                  });
                  setRevealedGuides(next);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary whitespace-nowrap"
              >
                {allRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{allRevealed ? 'Hide all guides' : 'Show all guides'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadAllPdf(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Questions PDF</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadAllPdf(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-[12px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Full PDF (with guide)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveToNotes()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground whitespace-nowrap"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                <span>Save to notes</span>
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {items.map((item, idx) => {
              const guideVisible = Boolean(revealedGuides[idx]);
              return (
                <article
                  key={`${item.title}-${idx}`}
                  className="rounded-2xl border border-border/80 bg-card p-5 shadow-soft sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium text-muted-foreground">
                        Item {idx + 1} · {searchedLabel.subject}
                      </p>
                      <h2 className="mt-0.5 font-display text-[19px] font-semibold leading-snug tracking-tight text-foreground">
                        {item.title}
                      </h2>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.scoringGuide && (
                        <button
                          type="button"
                          onClick={() => toggleGuide(idx)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary whitespace-nowrap"
                        >
                          {guideVisible ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                          <span>{guideVisible ? 'Hide guide' : 'Scoring guide'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDownloadSinglePdf(item, idx)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-2.5 py-1.5 text-[12px] font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground whitespace-nowrap"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>

                  <MarkdownWithMath
                    content={item.scenario}
                    className="mt-4 border-t border-border/60 pt-4 text-[13.5px]"
                  />

                  {guideVisible && item.scoringGuide && (
                    <div className="mt-4 rounded-xl border border-primary/20 bg-secondary/45 p-4">
                      <p className="text-[12px] font-semibold tracking-[0.04em] text-primary">
                        Expected response & scoring guide
                      </p>
                      <MarkdownWithMath
                        content={item.scoringGuide}
                        className="mt-2 text-[13px]"
                      />
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {sources.length > 0 && (
            <section className="rounded-2xl border border-border/80 bg-card/70 p-5">
              <h3 className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground">
                Sources found via Google Search
              </h3>
              <ul className="mt-2.5 grid gap-2 sm:grid-cols-2">
                {sources.map((src) => (
                  <li key={src.uri}>
                    <a
                      href={src.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-background px-3.5 py-2 text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                    >
                      <span className="truncate">{src.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
