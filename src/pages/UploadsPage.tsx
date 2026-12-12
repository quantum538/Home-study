import React, { useRef, useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { RoutePath, RouteSearch } from '../components/AppShell';
import { MarkdownWithMath } from '../components/MarkdownWithMath';
import { useToast } from '../components/Toast';
import { useStudy, type LearnerNote } from '../lib/store';
import { DEFAULT_SUBJECT, O_LEVEL_SUBJECTS } from '../lib/subjects';

interface UploadsPageProps {
  onNavigate: (to: RoutePath, search?: RouteSearch) => void;
}

interface SearchHit {
  note: LearnerNote;
  excerpt: string;
}

export function UploadsPage({ onNavigate }: UploadsPageProps) {
  const toast = useToast();
  const { learnerNotes, loadingData, addLearnerNote, deleteLearnerNote } = useStudy();

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [subject, setSubject] = useState<string>(DEFAULT_SUBJECT);
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploading, setUploading] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHit[] | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async () => {
    if (!selectedFile) {
      toast.error('Choose the file you want to add.');
      return;
    }
    if (selectedFile.size > 10 * 1024 * 1024) {
      toast.error('File is too large', 'Please select a file under 10 MB.');
      return;
    }

    setUploading(true);
    setUploadStatus('Reading the words out of your file…');

    try {
      let body: Record<string, string> = {
        fileName: selectedFile.name,
        mimeType: selectedFile.type || 'application/octet-stream',
        subject,
        title: noteTitle.trim(),
      };

      if (
        selectedFile.type.startsWith('text/') ||
        /\.(txt|md)$/i.test(selectedFile.name)
      ) {
        body.textContent = await selectedFile.text();
      } else {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || '');
            resolve(res.includes(',') ? res.split(',')[1] : res);
          };
          reader.onerror = () => reject(new Error('Could not read file.'));
          reader.readAsDataURL(selectedFile);
        });
        body.base64 = base64;
      }

      const res = await fetch('/api/uploads/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.note) {
        throw new Error(data.error || 'That file could not be read.');
      }

      await addLearnerNote(data.note);
      toast.success('Added to My notes', 'The assistant will use it when answering you.');
      setSelectedFile(null);
      setNoteTitle('');
      setModalOpen(false);
    } catch (err) {
      toast.error(
        'Could not add note',
        err instanceof Error ? err.message : 'Try a PDF or a clear photo of your notes.',
      );
    } finally {
      setUploading(false);
      setUploadStatus('');
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      toast.error('Type the concept you are looking for.');
      return;
    }

    const terms = q.split(/\s+/).filter(Boolean);
    const matches: SearchHit[] = [];

    for (const note of learnerNotes) {
      const hay = `${note.title}\n${note.extractedText}`.toLowerCase();
      const firstTerm = terms.find((t) => hay.includes(t));
      if (firstTerm) {
        const idx = note.extractedText.toLowerCase().indexOf(firstTerm);
        const start = Math.max(0, idx - 80);
        const excerpt = note.extractedText.slice(start, start + 260).trim();
        matches.push({ note, excerpt: excerpt || note.extractedText.slice(0, 240) });
      }
    }
    setSearchHits(matches);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-medium text-muted-foreground">My own notes</p>
          <h1 className="mt-1.5 font-display text-[28px] font-semibold leading-tight tracking-tight text-foreground sm:text-[34px]">
            Bring your own notes to the assistant
          </h1>
          <p className="mt-1.5 max-w-xl text-[13.5px] leading-relaxed text-muted-foreground">
            Upload the notes, handouts and exercise books you already study from. When you ask the
            assistant a question, it looks through them first.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-primary-foreground shadow-soft transition-colors hover:bg-primary/90 whitespace-nowrap"
        >
          <Upload className="h-4 w-4" strokeWidth={2} />
          <span>Add a note</span>
        </button>
      </header>

      <form
        onSubmit={handleSearch}
        className="rounded-2xl border border-border/80 bg-card p-4 shadow-soft"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="e.g. balancing chemical equations"
            className="h-11 flex-1 rounded-xl border border-border bg-background px-3.5 text-[13.5px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap"
          >
            <Search className="h-4 w-4" />
            <span>Search my notes</span>
          </button>
        </div>
      </form>

      {searchHits && (
        <section className="space-y-3">
          <h2 className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground">
            What your notes say
          </h2>
          {searchHits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
              <p className="text-[14px] font-semibold text-foreground">
                Nothing in your uploads covers that yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">
                Add the notes that cover it, or ask the assistant and it will teach the concept from
                the O-Level syllabus.
              </p>
              <button
                type="button"
                onClick={() =>
                  onNavigate('/assistant', { q: searchQuery.trim(), subject: DEFAULT_SUBJECT })
                }
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-[13px] font-semibold text-foreground hover:bg-secondary"
              >
                <Sparkles className="h-4 w-4 text-primary" />
                <span>Ask the assistant anyway</span>
              </button>
            </div>
          ) : (
            searchHits.map(({ note, excerpt }) => (
              <article
                key={note.id}
                className="rounded-2xl border border-border/80 bg-card p-4 shadow-soft"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-[17px] font-semibold text-foreground">
                      {note.title}
                    </h3>
                    <p className="text-[12px] text-muted-foreground">{note.subject}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('/assistant', {
                        q: searchQuery.trim(),
                        subject: note.subject || DEFAULT_SUBJECT,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Explain with this note</span>
                  </button>
                </div>
                <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">
                  {excerpt}…
                </p>
              </article>
            ))
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground">
          Your uploads
        </h2>
        {loadingData ? (
          <div className="space-y-2">
            {[0, 1].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-secondary/70" />
            ))}
          </div>
        ) : learnerNotes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary">
              <Upload className="h-5 w-5" strokeWidth={1.8} />
            </span>
            <h2 className="mt-4 font-display text-[19px] font-semibold text-foreground">
              No notes uploaded yet
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-muted-foreground">
              Add a PDF or a photo of the notes you already study from. They stay private to your
              account.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {learnerNotes.map((note) => {
              const Icon = note.kind === 'image' ? ImageIcon : FileText;
              const isExpanded = expandedId === note.id;
              return (
                <article
                  key={note.id}
                  className="rounded-xl border border-border/80 bg-card px-4 py-3.5 shadow-soft"
                >
                  <div className="flex items-start gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
                      <Icon className="h-4 w-4" strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold text-foreground">
                        {note.title}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-muted-foreground tabular-nums">
                        {note.subject} · {note.fileName} · {(note.chars / 1000).toFixed(1)}k
                        characters read
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : note.id)}
                      className="rounded-lg border border-border px-2.5 py-1 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary whitespace-nowrap"
                    >
                      {isExpanded ? 'Hide text' : 'View text'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteLearnerNote(note.id)}
                      aria-label="Remove this note"
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {isExpanded && (
                    <MarkdownWithMath
                      content={note.extractedText}
                      className="mt-3 max-h-80 overflow-y-auto border-t border-border/60 pt-3 text-[13px]"
                    />
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Note Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !uploading) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-lift">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-semibold text-foreground">Add your notes</h2>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Choose a PDF, photo of your exercise book, or text file.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !uploading && setModalOpen(false)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
                  className="hidden"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-dashed border-border bg-background px-3.5 py-3.5 text-left text-[13px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                >
                  <Upload className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate">
                    {selectedFile ? selectedFile.name : 'Choose a PDF, photo or text file'}
                  </span>
                </button>
              </div>

              <div>
                <label htmlFor="upload-title" className="block text-[12.5px] font-medium text-foreground">
                  Name it (optional)
                </label>
                <input
                  id="upload-title"
                  type="text"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="e.g. S3 Chemistry revision book"
                  className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-[13.5px] text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="upload-subject" className="block text-[12.5px] font-medium text-foreground">
                  Subject
                </label>
                <select
                  id="upload-subject"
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

              {uploading && uploadStatus && (
                <p className="flex items-center gap-2 text-[12px] text-muted-foreground">
                  <LoaderCircle className="h-4 w-4 animate-spin text-primary" />
                  <span>{uploadStatus}</span>
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-[13px] font-medium text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => void handleUpload()}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {uploading && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  <span>Add my note</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
