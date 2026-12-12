import React, { useEffect, useRef, useState } from 'react';
import {
  FileDown,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import type { RoutePath, RouteSearch } from '../components/AppShell';
import { MarkdownWithMath } from '../components/MarkdownWithMath';
import { useToast } from '../components/Toast';
import { downloadStudyPdf } from '../lib/pdf';
import { useStudy, type StudyMessage, type StudyThread } from '../lib/store';
import { DEFAULT_SUBJECT, O_LEVEL_SUBJECTS } from '../lib/subjects';

interface AssistantPageProps {
  initialSearch?: RouteSearch;
  onNavigate: (to: RoutePath, search?: RouteSearch) => void;
}

interface AttachedFile {
  name: string;
  mimeType: string;
  base64?: string;
  textContent?: string;
}

const STARTER_QUESTIONS = [
  {
    subject: 'Biology',
    text: 'Why does a plant wilt when it has no water?',
  },
  {
    subject: 'Mathematics',
    text: 'How do I work out speed when the time is given in minutes?',
  },
  {
    subject: 'Chemistry',
    text: 'Explain why an iron nail rusts but a gold ring does not.',
  },
];

export function AssistantPage({ initialSearch, onNavigate }: AssistantPageProps) {
  const toast = useToast();
  const {
    threads,
    learnerNotes,
    loadThreadMessages,
    saveAssistantExchange,
    appendDiagramMessage,
    deleteThread,
  } = useStudy();

  const [activeThread, setActiveThread] = useState<StudyThread | null>(null);
  const [messages, setMessages] = useState<StudyMessage[]>([]);
  const [subject, setSubject] = useState<string>(initialSearch?.subject || DEFAULT_SUBJECT);
  const [question, setQuestion] = useState('');
  const [attachments, setAttachments] = useState<AttachedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [diagramBusy, setDiagramBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastHandledQRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, busy, diagramBusy]);

  const handleSelectThread = async (thread: StudyThread) => {
    setActiveThread(thread);
    setSubject(thread.subject || DEFAULT_SUBJECT);
    try {
      const loaded = await loadThreadMessages(thread.id);
      setMessages(loaded);
    } catch {
      toast.error('That conversation could not be opened.');
    }
  };

  const handleNewQuestion = () => {
    setActiveThread(null);
    setMessages([]);
    setQuestion('');
    setAttachments([]);
  };

  const findRelevantLearnerNotes = (qText: string, subj: string): string => {
    if (!learnerNotes.length) return '';
    const terms = qText
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 3);
    const matches = learnerNotes
      .filter((n) => n.subject === subj || terms.some((t) => n.extractedText.toLowerCase().includes(t)))
      .slice(0, 3);
    return matches
      .map((m) => `From learner's note "${m.title}" (${m.subject}):\n${m.extractedText.slice(0, 3500)}`)
      .join('\n\n');
  };

  const sendQuestion = async (promptText: string, forSubject = subject, files = attachments) => {
    const clean = promptText.trim();
    if (!clean || busy) return;

    const now = Date.now();
    const optimisticUser: StudyMessage = {
      id: `temp-u-${now}`,
      threadId: activeThread?.id || 'pending',
      role: 'user',
      content: clean,
      attachmentNames: files.map((f) => f.name),
      createdAtMs: now,
    };
    const streamingMsgId = `temp-a-${now}`;

    setMessages((prev) => [...prev, optimisticUser]);
    setQuestion('');
    setAttachments([]);
    setBusy(true);

    try {
      const learnerNoteContext = findRelevantLearnerNotes(clean, forSubject);
      const res = await fetch('/api/assistant/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: clean,
          subject: forSubject,
          history: messages.map((m) => ({ role: m.role, content: m.content })),
          learnerNoteContext,
          attachments: files,
          stream: true,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'The assistant could not reply.');
      }

      const contentType = res.headers.get('content-type') || '';
      let finalAnswer = '';

      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let addedStreamingBubble = false;

        while (true) {
          const { done, value } = await reader.read();
          if (value) {
            buffer += decoder.decode(value, { stream: !done });
          }

          const blocks = buffer.split('\n\n');
          buffer = done ? '' : blocks.pop() || '';

          for (const block of blocks) {
            const dataLine = block
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            const payload = JSON.parse(dataLine.slice(6));
            if (payload.error) {
              throw new Error(payload.error);
            }
            if (payload.chunk) {
              finalAnswer += payload.chunk;
              if (!addedStreamingBubble) {
                addedStreamingBubble = true;
                setMessages((prev) => [
                  ...prev,
                  {
                    id: streamingMsgId,
                    threadId: activeThread?.id || 'pending',
                    role: 'assistant',
                    content: finalAnswer,
                    createdAtMs: now + 1,
                  },
                ]);
              } else {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === streamingMsgId ? { ...m, content: finalAnswer } : m,
                  ),
                );
              }
            }
            if (payload.done && payload.answer) {
              finalAnswer = payload.answer;
            }
          }
          if (done) break;
        }
      } else {
        const data = await res.json();
        finalAnswer = data.answer || '';
      }

      if (!finalAnswer.trim()) {
        throw new Error('The assistant returned an empty reply.');
      }

      const saved = await saveAssistantExchange({
        threadId: activeThread?.id || null,
        subject: forSubject,
        question: clean,
        answer: finalAnswer.trim(),
        attachmentNames: files.map((f) => f.name),
      });

      setActiveThread(saved.thread);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id && m.id !== streamingMsgId),
        ...saved.messages,
      ]);
    } catch (err) {
      setMessages((prev) =>
        prev.filter((m) => m.id !== optimisticUser.id && m.id !== streamingMsgId),
      );
      toast.error(
        'Could not answer right now',
        err instanceof Error ? err.message : 'Please try again in a moment.',
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialSearch?.q && lastHandledQRef.current !== initialSearch.q) {
      lastHandledQRef.current = initialSearch.q;
      const targetSubject = initialSearch.subject || DEFAULT_SUBJECT;
      setSubject(targetSubject);
      void sendQuestion(initialSearch.q, targetSubject, []);
    }
  }, [initialSearch?.q, initialSearch?.subject]);

  const handleDrawDiagram = async () => {
    const conceptText =
      activeThread?.title ||
      messages.find((m) => m.role === 'user')?.content ||
      'Key syllabus concept';
    if (!activeThread || diagramBusy) return;

    setDiagramBusy(true);
    try {
      const res = await fetch('/api/assistant/diagram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concept: conceptText, subject }),
      });
      const data = await res.json();
      if (!res.ok || !data.svg) {
        throw new Error(data.error || 'Could not draw concept picture.');
      }
      const savedMsg = await appendDiagramMessage({
        threadId: activeThread.id,
        concept: conceptText,
        caption: data.caption,
        svg: data.svg,
      });
      setMessages((prev) => [...prev, savedMsg]);
    } catch (err) {
      toast.error(
        'Picture could not be drawn',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setDiagramBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      toast.error('File is too large', 'Please choose a file under 6 MB.');
      return;
    }

    if (file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name)) {
      const textContent = await file.text();
      setAttachments((prev) => [
        ...prev.slice(0, 2),
        { name: file.name, mimeType: 'text/plain', textContent },
      ]);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setAttachments((prev) => [
        ...prev.slice(0, 2),
        {
          name: file.name,
          mimeType: file.type || 'application/pdf',
          base64,
        },
      ]);
    };
    reader.readAsDataURL(file);
  };

  const isEmpty = messages.length === 0 && !busy;

  return (
    <div className="lg:grid lg:grid-cols-[248px_1fr] lg:gap-6">
      {/* Recent Questions Sidebar */}
      <aside className="hidden lg:flex lg:h-[calc(100dvh-5.5rem)] lg:flex-col">
        <button
          type="button"
          onClick={handleNewQuestion}
          className="flex items-center justify-center gap-2 rounded-xl bg-primary px-3.5 py-2.5 text-[13px] font-semibold text-primary-foreground shadow-soft transition-colors hover:bg-primary/90 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
          <span>New question</span>
        </button>

        <p className="mb-2 mt-5 px-1 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground">
          Recent questions
        </p>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
          {threads.length === 0 ? (
            <p className="px-1 text-[12.5px] leading-relaxed text-muted-foreground">
              Nothing yet. Ask your first question and it stays saved here.
            </p>
          ) : (
            threads.map((t) => {
              const isActive = t.id === activeThread?.id;
              return (
                <div
                  key={t.id}
                  className={`group flex items-center gap-1 rounded-xl px-2.5 py-2 transition-colors ${
                    isActive ? 'bg-card shadow-soft border border-border/70' : 'hover:bg-card/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleSelectThread(t)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate text-[13px] font-medium text-foreground">
                      {t.title}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                      {t.subject}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isActive) handleNewQuestion();
                      void deleteThread(t.id);
                    }}
                    aria-label="Delete conversation"
                    className="rounded-lg p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/notes')}
          className="mt-4 rounded-xl border border-dashed border-border bg-card/60 px-3 py-2.5 text-left text-[12px] leading-relaxed text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        >
          Looking for written notes instead? Search the notes library.
        </button>
      </aside>

      {/* Main Conversation Surface */}
      <section className="flex h-[calc(100dvh-7.5rem)] flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-soft lg:h-[calc(100dvh-5.5rem)]">
        <header className="flex items-center gap-3 border-b border-border/80 px-4 py-3 sm:px-5">
          <span className="hidden h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground sm:grid">
            <Sparkles className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-[16px] font-semibold tracking-tight text-foreground">
              {activeThread?.title || 'Study assistant'}
            </h1>
            <p className="truncate text-[12px] text-muted-foreground">
              {activeThread
                ? `${activeThread.subject} · explained step by step`
                : 'The concept first, the answer last.'}
            </p>
          </div>
          {threads.length > 0 && (
            <select
              aria-label="Recent questions"
              value={activeThread?.id || ''}
              onChange={(e) => {
                const found = threads.find((t) => t.id === e.target.value);
                if (found) void handleSelectThread(found);
                else handleNewQuestion();
              }}
              className="h-9 max-w-[150px] rounded-lg border border-border bg-background px-2 text-[12px] text-foreground lg:hidden"
            >
              <option value="">New question</option>
              {threads.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleNewQuestion}
            className="hidden rounded-lg border border-border px-3 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground lg:inline-flex whitespace-nowrap"
          >
            Clear
          </button>
        </header>

        {/* Chat Messages */}
        <div ref={scrollRef} className="flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-6">
          {isEmpty && (
            <div className="mx-auto max-w-lg py-6 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary">
                <Sparkles className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <h2 className="mt-4 font-display text-[22px] font-semibold tracking-tight text-foreground text-balance">
                Ask anything from your syllabus
              </h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
                You will not get a bare answer. The assistant explains the whole idea in plain
                words first, then shows the worked solution, and you can save it as a PDF.
              </p>

              <div className="mt-6 space-y-2 text-left">
                {STARTER_QUESTIONS.map((item) => (
                  <button
                    key={item.text}
                    type="button"
                    onClick={() => {
                      setSubject(item.subject);
                      void sendQuestion(item.text, item.subject, []);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl border border-border/80 bg-background/70 px-4 py-3 text-left transition-colors hover:border-primary/40 hover:bg-secondary/60"
                  >
                    <span className="shrink-0 text-[11px] font-semibold text-primary">
                      {item.subject.slice(0, 3).toUpperCase()}
                    </span>
                    <span className="text-[13px] text-foreground">{item.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) =>
            msg.role === 'user' ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl bg-primary px-4 py-3 text-[13.5px] leading-relaxed text-primary-foreground sm:max-w-[75%]">
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                    <p className="mt-1.5 text-[11.5px] text-primary-foreground/75">
                      Attached: {msg.attachmentNames.join(', ')}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div key={msg.id} className="space-y-3">
                <div className="rounded-2xl border border-border/80 bg-background/60 p-4 sm:p-5">
                  <MarkdownWithMath content={msg.content} className="text-[13.5px]" />
                  {msg.diagramSvg && (
                    <div
                      className="mt-4 overflow-hidden rounded-xl border border-border bg-white p-2"
                      dangerouslySetInnerHTML={{ __html: msg.diagramSvg }}
                    />
                  )}
                </div>

                {!msg.id.startsWith('temp-a-') && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadStudyPdf({
                          title: activeThread?.title || 'Study explanation',
                          subtitle: `${subject} · Home Study Uganda O-Level`,
                          body: msg.content,
                          filename: activeThread?.title || 'study-explanation',
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary whitespace-nowrap"
                    >
                      <FileDown className="h-3.5 w-3.5 text-primary" />
                      <span>Save PDF</span>
                    </button>

                    {!msg.diagramSvg && (
                      <button
                        type="button"
                        onClick={() => void handleDrawDiagram()}
                        disabled={diagramBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50 whitespace-nowrap"
                      >
                        {diagramBusy ? (
                          <LoaderCircle className="h-3.5 w-3.5 animate-spin text-primary" />
                        ) : (
                          <ImageIcon className="h-3.5 w-3.5 text-primary" />
                        )}
                        <span>Draw diagram</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onNavigate('/notes', {
                          concept: activeThread?.title || '',
                          subject,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Study notes</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onNavigate('/videos', {
                          concept: activeThread?.title || '',
                          subject,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap"
                    >
                      <Youtube className="h-3.5 w-3.5" />
                      <span>Video lessons</span>
                    </button>
                  </div>
                )}
              </div>
            ),
          )}

          {busy && !messages.some((m) => m.id.startsWith('temp-a-')) && (
            <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
              <LoaderCircle className="h-4 w-4 animate-spin text-primary" />
              <span>Working through the concept…</span>
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="border-t border-border/80 bg-background/50 p-3 sm:p-4">
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {attachments.map((file, idx) => (
                <span
                  key={`${file.name}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[12px] text-foreground"
                >
                  <span className="max-w-[160px] truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remove attachment"
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendQuestion(question);
              }
            }}
            placeholder="Ask a question or paste a homework problem…"
            className="w-full resize-none rounded-xl border border-border bg-card px-3.5 py-2.5 text-[13.5px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-[12.5px] font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap"
            >
              <Paperclip className="h-3.5 w-3.5" />
              <span>Attach note</span>
            </button>

            <select
              aria-label="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="h-9 rounded-xl border border-border bg-card px-3 text-[12.5px] font-medium text-foreground focus:border-primary focus:outline-none"
            >
              {O_LEVEL_SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void sendQuestion(question)}
              disabled={busy || !question.trim()}
              aria-label="Send question"
              className="ml-auto inline-flex h-9 items-center gap-2 rounded-xl bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-45 whitespace-nowrap"
            >
              {busy ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" strokeWidth={2} />
              )}
              <span>Explain</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
