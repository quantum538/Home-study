import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  CheckCircle2,
  Circle,
  CirclePlay,
  ClipboardList,
  FileText,
  Sparkles,
  Youtube,
} from 'lucide-react';
import type { RoutePath, RouteSearch } from '../components/AppShell';
import { useStudy } from '../lib/store';
import {
  formatMinutesTotal,
  formatTime12,
  shortWeekdayLabel,
  toIsoDate,
} from '../lib/subjects';

interface TodayPageProps {
  onNavigate: (to: RoutePath, search?: RouteSearch) => void;
}

const SECTION_CARDS: Array<{
  to: RoutePath;
  icon: typeof Sparkles;
  title: string;
  text: string;
}> = [
  {
    to: '/assistant',
    icon: Sparkles,
    title: 'Study assistant',
    text: 'Explains the whole concept in plain words before it shows the answer.',
  },
  {
    to: '/plan',
    icon: CalendarDays,
    title: 'Study plan',
    text: 'Plan each day in realistic blocks and get reminded at study time.',
  },
  {
    to: '/timetable',
    icon: CalendarRange,
    title: 'Timetable',
    text: 'Set repeating weekly study slots that alert you at start time.',
  },
  {
    to: '/videos',
    icon: Youtube,
    title: 'Video lessons',
    text: 'Recent Uganda O-Level lessons that play right inside Home Study.',
  },
  {
    to: '/notes',
    icon: FileText,
    title: 'Study notes',
    text: 'Search notes for any concept and download them as a PDF.',
  },
  {
    to: '/scenarios',
    icon: ClipboardList,
    title: 'UNEB scenarios',
    text: 'Gather new-curriculum scenario items with scoring guides and PDF export.',
  },
];

export function TodayPage({ onNavigate }: TodayPageProps) {
  const { user, loadingData, planItems, updatePlanItem } = useStudy();

  const firstName = (user?.displayName || '').trim().split(' ')[0];
  const todayStr = toIsoDate();
  const todayItems = planItems
    .filter((i) => i.planDate === todayStr)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const pendingToday = todayItems.filter((i) => i.status !== 'done');
  const focusItem = pendingToday[0] || todayItems[0] || null;

  const weekData = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - idx));
    const iso = toIsoDate(d);
    const minutes = planItems
      .filter((i) => i.planDate === iso && i.status === 'done')
      .reduce((acc, cur) => acc + (cur.durationMinutes || 0), 0);
    return {
      label: shortWeekdayLabel(d),
      minutes,
    };
  });

  const maxMinutes = Math.max(60, ...weekData.map((d) => d.minutes));
  const totalWeekMinutes = weekData.reduce((acc, cur) => acc + cur.minutes, 0);

  const formattedDate = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  return (
    <div className="space-y-7">
      <header>
        <p className="text-[12px] font-medium text-muted-foreground">{formattedDate}</p>
        <h1 className="mt-1.5 font-display text-[28px] font-semibold leading-tight tracking-tight text-foreground sm:text-[36px] text-balance">
          Welcome back{firstName ? `, ${firstName}` : ''}.
        </h1>
        <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-muted-foreground">
          {loadingData
            ? 'Checking your study plan for today…'
            : pendingToday.length > 0
              ? `${pendingToday.length} study block${pendingToday.length > 1 ? 's' : ''} waiting today. Ask the assistant anything you are stuck on.`
              : 'Nothing is waiting on you right now. Plan a block, or ask the assistant about anything from your O-Level syllabus.'}
        </p>
      </header>

      {/* Dominant Focus Hero Card */}
      <section className="relative overflow-hidden rounded-[1.5rem] bg-primary text-primary-foreground shadow-lift">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full border border-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-4 top-10 h-40 w-40 rounded-full border border-white/10"
        />

        <div className="relative p-6 sm:p-9">
          <p className="text-[12px] font-medium tracking-[0.04em] text-primary-foreground/75">
            {focusItem ? "Today's focus" : 'Nothing planned yet'}
          </p>

          {focusItem ? (
            <>
              <h2 className="mt-2.5 max-w-2xl font-display text-[26px] font-semibold leading-[1.15] tracking-tight sm:text-[34px] text-balance">
                {focusItem.title}
              </h2>
              <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-primary-foreground/80">
                {focusItem.focusNote ||
                  'Open the assistant and get the whole idea explained in plain words before the worked answer.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] font-medium text-primary-foreground/85">
                <span>{focusItem.subject}</span>
                <span aria-hidden="true">·</span>
                <span>New curriculum</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatTime12(focusItem.startTime)} · {focusItem.durationMinutes} min
                </span>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate('/assistant', {
                      q: `Explain ${focusItem.title} step by step for O-Level ${focusItem.subject}`,
                      subject: focusItem.subject,
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-[13.5px] font-semibold text-accent-foreground transition-colors hover:bg-accent/90 whitespace-nowrap"
                >
                  <span>Explain this topic</span>
                  <ArrowUpRight className="h-4 w-4" strokeWidth={2.1} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate('/videos', {
                      concept: focusItem.title,
                      subject: focusItem.subject,
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13.5px] font-medium text-primary-foreground transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <CirclePlay className="h-4 w-4" strokeWidth={1.8} />
                  <span>Watch the lesson</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className="mt-2.5 max-w-xl font-display text-[26px] font-semibold leading-[1.15] tracking-tight sm:text-[34px] text-balance">
                Your day is still open
              </h2>
              <p className="mt-3 max-w-lg text-[14px] leading-relaxed text-primary-foreground/80">
                Add one study block and Home Study will remind you when it starts, or jump straight
                into the Study Assistant to unpack a tough syllabus topic.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/plan')}
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-[13.5px] font-semibold text-accent-foreground transition-colors hover:bg-accent/90 whitespace-nowrap"
                >
                  <CalendarPlus className="h-4 w-4" strokeWidth={2.1} />
                  <span>Plan today</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/assistant')}
                  className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13.5px] font-medium text-primary-foreground transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <span>Ask a question</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Sections Grid */}
      <section>
        <h2 className="mb-3 text-[12px] font-semibold tracking-[0.06em] text-muted-foreground">
          Sections
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SECTION_CARDS.map(({ to, icon: Icon, title, text }) => (
            <button
              key={to}
              type="button"
              onClick={() => onNavigate(to)}
              className="group flex flex-col rounded-2xl border border-border/80 bg-card p-5 text-left shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift"
            >
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-secondary text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </span>
              <span className="mt-4 flex items-center gap-1 font-display text-[16px] font-semibold tracking-tight text-foreground">
                {title}
                <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </span>
              <span className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {text}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Today's Plan + Weekly Minutes */}
      <section className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-soft sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[18px] font-semibold tracking-tight text-foreground">
                Today&apos;s plan
              </h2>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                Tick off each study block when you finish
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/plan')}
              className="text-[12.5px] font-medium text-primary hover:underline whitespace-nowrap"
            >
              Manage plan
            </button>
          </div>

          {todayItems.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-border bg-background/60 px-4 py-8 text-center">
              <p className="text-[13px] font-medium text-foreground">No study blocks for today yet</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                Use Build my day to split your evening into clear 40-minute blocks.
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-border/70">
              {todayItems.map((item) => {
                const done = item.status === 'done';
                return (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                    <button
                      type="button"
                      onClick={() =>
                        void updatePlanItem(item.id, { status: done ? 'pending' : 'done' })
                      }
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      {done ? (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" />
                      ) : (
                        <Circle className="h-5 w-5 shrink-0 text-muted-foreground" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate text-[13.5px] font-medium ${
                            done ? 'text-muted-foreground line-through' : 'text-foreground'
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="mt-0.5 block text-[12px] text-muted-foreground tabular-nums">
                          {item.subject} · {formatTime12(item.startTime)} · {item.durationMinutes} min
                        </span>
                      </span>
                    </button>
                    <span className="shrink-0 text-[12px] font-medium text-muted-foreground">
                      {done ? 'Done' : 'To do'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-col rounded-2xl border border-border/80 bg-card p-5 shadow-soft sm:p-6">
          <h2 className="font-display text-[18px] font-semibold tracking-tight text-foreground">
            Your week
          </h2>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">
            Minutes finished each day
          </p>

          <div className="mt-6 flex flex-1 items-end justify-between gap-2">
            {weekData.map((d, idx) => (
              <div key={`${d.label}-${idx}`} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex h-28 w-full items-end justify-center">
                  <div
                    className={`w-full max-w-[28px] rounded-t-md transition-all ${
                      d.minutes > 0 ? 'bg-primary' : 'bg-secondary'
                    }`}
                    style={{
                      height: `${Math.max(8, Math.round((d.minutes / maxMinutes) * 112))}px`,
                    }}
                    title={`${d.label}: ${d.minutes} min`}
                  />
                </div>
                <span className="text-[11px] font-medium text-muted-foreground">{d.label}</span>
              </div>
            ))}
          </div>

          <p className="mt-4 border-t border-border/70 pt-3 text-[12.5px] text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground">
              {formatMinutesTotal(totalWeekMinutes)}
            </span>{' '}
            finished this week
          </p>
        </div>
      </section>
    </div>
  );
}
