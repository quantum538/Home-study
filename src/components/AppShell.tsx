import React, { useState } from 'react';
import {
  CalendarDays,
  CalendarRange,
  ClipboardList,
  FileText,
  Home,
  LogIn,
  LogOut,
  Menu,
  Sparkles,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../lib/store';

export type RoutePath =
  | '/'
  | '/assistant'
  | '/plan'
  | '/timetable'
  | '/videos'
  | '/notes'
  | '/scenarios'
  | '/uploads';

export interface RouteSearch {
  q?: string;
  concept?: string;
  subject?: string;
}

interface AppShellProps {
  route: RoutePath;
  onNavigate: (to: RoutePath, search?: RouteSearch) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ to: RoutePath; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }> = [
  { to: '/', label: 'Today', icon: Home },
  { to: '/assistant', label: 'Study assistant', icon: Sparkles },
  { to: '/plan', label: 'Study plan', icon: CalendarDays },
  { to: '/timetable', label: 'Timetable', icon: CalendarRange },
  { to: '/videos', label: 'Video lessons', icon: Youtube },
  { to: '/notes', label: 'Study notes', icon: FileText },
  { to: '/scenarios', label: 'UNEB scenarios', icon: ClipboardList },
  { to: '/uploads', label: 'My notes', icon: Upload },
];

export function AppShell({ route, onNavigate, children }: AppShellProps) {
  const { user, signIn, signOut } = useStudy();
  const [mobileOpen, setMobileOpen] = useState(false);

  const initials = (user?.displayName || user?.email || 'HS')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const BrandLockup = () => (
    <button
      type="button"
      onClick={() => {
        onNavigate('/');
        setMobileOpen(false);
      }}
      className="flex items-center gap-3 text-left"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-soft">
        <span className="font-display text-[15px] font-semibold leading-none tracking-tight">
          HS
        </span>
      </span>
      <span className="leading-tight">
        <span className="block font-display text-[17px] font-semibold tracking-tight text-foreground whitespace-nowrap">
          Home Study
        </span>
        <span className="block text-[11px] tracking-[0.06em] text-muted-foreground whitespace-nowrap">
          O-Level · Uganda
        </span>
      </span>
    </button>
  );

  const NavList = ({ onPick }: { onPick?: () => void }) => (
    <nav className="flex flex-col gap-1" aria-label="Primary sections">
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
        const active = route === to;
        return (
          <button
            key={to}
            type="button"
            onClick={() => {
              onNavigate(to);
              onPick?.();
            }}
            className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors whitespace-nowrap ${
              active
                ? 'bg-card font-semibold text-foreground shadow-soft border border-border/70'
                : 'font-medium text-muted-foreground hover:bg-card/70 hover:text-foreground'
            }`}
          >
            <Icon
              className={`h-[18px] w-[18px] shrink-0 ${
                active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'
              }`}
              strokeWidth={1.8}
            />
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </nav>
  );

  const AccountCard = () =>
    user ? (
      <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card/80 p-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-[12px] font-semibold text-secondary-foreground">
          {initials || 'HS'}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[13px] font-medium text-foreground">
            {user.displayName || user.email}
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">
            Synced with Google
          </span>
        </span>
        <button
          type="button"
          onClick={signOut}
          aria-label="Sign out"
          className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <LogOut className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </div>
    ) : (
      <button
        type="button"
        onClick={signIn}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-[13px] font-medium text-foreground shadow-soft transition-colors hover:bg-secondary"
      >
        <LogIn className="h-4 w-4 text-primary" strokeWidth={1.9} />
        <span className="whitespace-nowrap">Sign in with Google</span>
      </button>
    );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[268px_1fr]">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-border/80 bg-sidebar/90 px-4 py-6 lg:flex">
        <div className="px-1">
          <BrandLockup />
        </div>

        <div className="mt-8 flex-1 overflow-y-auto">
          <p className="mb-2 px-3 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground">
            Sections
          </p>
          <NavList />
        </div>

        <div className="mt-4 space-y-3">
          <div className="rounded-2xl bg-primary p-4 text-primary-foreground">
            <p className="font-display text-[15px] font-medium leading-snug">
              Learn the why, then the answer.
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-primary-foreground/75">
              The assistant explains a whole concept before it shows you the answer.
            </p>
          </div>
          <AccountCard />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-col">
        {/* Mobile Sticky Top Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-border/80 bg-background/95 px-4 py-3 backdrop-blur lg:hidden">
          <BrandLockup />
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="grid h-10 w-10 place-items-center rounded-xl border border-border bg-card text-foreground shadow-soft"
          >
            <Menu className="h-5 w-5" strokeWidth={1.8} />
          </button>
        </header>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
            <div
              className="fixed inset-0 bg-foreground/40 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <div className="fixed inset-y-0 right-0 flex w-[84vw] max-w-xs flex-col border-l border-border bg-sidebar p-5 shadow-lift">
              <div className="flex items-center justify-between">
                <BrandLockup />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close menu"
                  className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-card hover:text-foreground"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-6 flex-1 overflow-y-auto">
                <NavList onPick={() => setMobileOpen(false)} />
              </div>
              <div className="mt-4">
                <AccountCard />
              </div>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-6 sm:px-7 sm:pt-9 lg:px-12 lg:pt-11">
          {children}
        </main>
      </div>
    </div>
  );
}
