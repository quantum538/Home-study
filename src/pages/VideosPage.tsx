import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  FileDown,
  LoaderCircle,
  Play,
  Search,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import type { RouteSearch } from '../components/AppShell';
import { useToast } from '../components/Toast';
import { downloadStudyPdf } from '../lib/pdf';
import { useStudy } from '../lib/store';
import { DEFAULT_SUBJECT, O_LEVEL_SUBJECTS } from '../lib/subjects';

interface VideoLesson {
  video_id: string;
  title: string;
  channel: string;
  lengthText?: string;
  publishedTime?: string;
  why: string;
  description: string;
}

interface VideosPageProps {
  initialSearch?: RouteSearch;
}

export function VideosPage({ initialSearch }: VideosPageProps) {
  const toast = useToast();
  const { savedVideos, saveVideoCard, deleteSavedVideo } = useStudy();

  const [concept, setConcept] = useState(initialSearch?.concept || '');
  const [subject, setSubject] = useState<string>(initialSearch?.subject || DEFAULT_SUBJECT);
  const [videos, setVideos] = useState<VideoLesson[]>([]);
  const [busy, setBusy] = useState(false);
  const [activeVideo, setActiveVideo] = useState<VideoLesson | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const lastHandledConceptRef = useRef<string | undefined>(undefined);

  const searchVideos = async (targetConcept = concept, targetSubject = subject) => {
    const clean = targetConcept.trim();
    if (!clean) {
      toast.error('Type the concept you want lessons for.');
      return;
    }
    setBusy(true);
    setVideos([]);
    try {
      const res = await fetch('/api/videos/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concept: clean, subject: targetSubject }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Video lessons could not be searched.');
      }
      setVideos(data.videos || []);
      if (!data.videos?.length) {
        toast.error('No lessons found for that', 'Try simpler keywords.');
      }
    } catch (err) {
      toast.error(
        'Lessons could not be searched',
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
      void searchVideos(initialSearch.concept, targetSubject);
    }
  }, [initialSearch?.concept, initialSearch?.subject]);

  useEffect(() => {
    if (!activeVideo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveVideo(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeVideo]);

  const handleSaveCard = async (v: VideoLesson) => {
    await saveVideoCard({
      videoId: v.video_id,
      title: v.title,
      channel: v.channel,
      subject,
      concept: concept.trim() || v.title,
      why: v.why,
      description: v.description,
    });
    downloadStudyPdf({
      title: v.title,
      subtitle: `${v.channel} · ${subject}${concept.trim() ? ` · ${concept.trim()}` : ''}`,
      body: [
        `## Why this lesson\n${v.why}`,
        `## About the video\n${v.description}`,
        `## Watch it\nhttps://www.youtube.com/watch?v=${v.video_id}`,
      ].join('\n\n'),
      filename: v.title,
    });
    toast.success('Study card saved & downloaded');
  };

  return (
    <div className="space-y-6">
      <header>
        <p className="text-[12px] font-medium text-muted-foreground">Video lessons</p>
        <h1 className="mt-1.5 font-display text-[28px] font-semibold leading-tight tracking-tight text-foreground sm:text-[34px]">
          Watch the best lesson for the concept
        </h1>
        <p className="mt-1.5 max-w-xl text-[13.5px] leading-relaxed text-muted-foreground">
          Recent Uganda new-curriculum O-Level lessons play inside Home Study, so nothing pulls you
          away. Save a study card for the ones worth returning to.
        </p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void searchVideos();
        }}
        className="rounded-2xl border border-border/80 bg-card p-4 shadow-soft"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={concept}
            onChange={(e) => setConcept(e.target.value)}
            placeholder="e.g. transport of water in plants"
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
            <span>Find lessons</span>
          </button>
        </div>
      </form>

      {busy && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="overflow-hidden rounded-2xl border border-border/80 bg-card">
              <div className="aspect-video animate-pulse bg-secondary/70" />
              <div className="space-y-2 p-4">
                <div className="h-3 w-4/5 animate-pulse rounded bg-secondary/70" />
                <div className="h-3 w-2/5 animate-pulse rounded bg-secondary/60" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!busy && videos.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {videos.map((v) => {
            const thumbFailed = failedThumbIds[v.video_id];
            return (
              <article
                key={v.video_id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift"
              >
                <button
                  type="button"
                  onClick={() => setActiveVideo(v)}
                  aria-label={`Play ${v.title}`}
                  className="relative aspect-video w-full overflow-hidden bg-primary/10"
                >
                  {!thumbFailed ? (
                    <img
                      src={`https://i.ytimg.com/vi/${v.video_id}/hqdefault.jpg`}
                      alt={v.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedThumbIds((prev) => ({ ...prev, [v.video_id]: true }))
                      }
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-secondary p-4 text-center">
                      <Youtube className="h-8 w-8 text-primary" />
                      <span className="mt-1.5 line-clamp-2 text-[12px] font-medium text-foreground">
                        {v.title}
                      </span>
                    </div>
                  )}
                  <span className="absolute inset-0 grid place-items-center bg-gradient-to-t from-black/55 via-black/10 to-transparent">
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-white/95 text-primary shadow-lg transition-transform group-hover:scale-110">
                      <Play className="ml-0.5 h-4 w-4" fill="currentColor" strokeWidth={0} />
                    </span>
                  </span>
                </button>

                <div className="flex flex-1 flex-col p-4">
                  <h3 className="line-clamp-2 text-[14px] font-semibold leading-snug text-foreground">
                    {v.title}
                  </h3>
                  <p className="mt-1 text-[11.5px] font-medium text-muted-foreground">
                    {v.channel}
                    {v.publishedTime ? ` · ${v.publishedTime}` : ''}
                    {v.lengthText ? ` · ${v.lengthText}` : ''}
                  </p>
                  <p className="mt-2 line-clamp-3 text-[12.5px] leading-relaxed text-muted-foreground">
                    {v.why}
                  </p>

                  <div className="mt-auto flex items-center gap-2 border-t border-border/70 pt-3">
                    <button
                      type="button"
                      onClick={() => setActiveVideo(v)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-primary transition-colors hover:bg-secondary whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Watch here</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveCard(v)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground whitespace-nowrap"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>Save card</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!busy && videos.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-14 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary">
            <Youtube className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <h2 className="mt-4 font-display text-[19px] font-semibold text-foreground">
            Search a concept to begin
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-muted-foreground">
            Try “balancing chemical equations”, “the water cycle” or “finding the gradient of a
            line”.
          </p>
        </div>
      )}

      {/* Saved Video Cards */}
      {savedVideos.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground">
            Saved lesson cards
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {savedVideos.map((card) => (
              <div
                key={card.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-soft"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                    <Bookmark className="h-3.5 w-3.5 text-primary" />
                    <span>{card.subject}</span>
                    {card.channel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{card.channel}</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveVideo({
                        video_id: card.videoId,
                        title: card.title,
                        channel: card.channel,
                        why: card.why,
                        description: card.description,
                      })
                    }
                    className="mt-1 block text-left text-[13.5px] font-semibold text-foreground hover:text-primary"
                  >
                    {card.title}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteSavedVideo(card.id)}
                  aria-label="Remove saved video"
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Embedded Video Player Modal */}
      {activeVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveVideo(null);
          }}
        >
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-border bg-card shadow-lift">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="truncate font-display text-[15px] font-semibold text-foreground">
                {activeVideo.title}
              </h2>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                aria-label="Close player"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                key={activeVideo.video_id}
                src={`https://www.youtube.com/embed/${activeVideo.video_id}?autoplay=1&rel=0&playsinline=1`}
                title={activeVideo.title}
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
            <div className="space-y-2 p-4">
              <p className="text-[12px] font-medium text-muted-foreground">
                {activeVideo.channel}
                {activeVideo.publishedTime ? ` · ${activeVideo.publishedTime}` : ''}
                {activeVideo.lengthText ? ` · ${activeVideo.lengthText}` : ''}
              </p>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {activeVideo.description || activeVideo.why}
              </p>
              <a
                href={`https://www.youtube.com/watch?v=${activeVideo.video_id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-primary hover:underline"
              >
                <span>Open on YouTube</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
