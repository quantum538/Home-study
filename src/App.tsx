import { useEffect, useState } from 'react';
import { AppShell, type RoutePath, type RouteSearch } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { StudyProvider } from './lib/store';
import { AssistantPage } from './pages/AssistantPage';
import { NotesPage } from './pages/NotesPage';
import { PlanPage } from './pages/PlanPage';
import { ScenariosPage } from './pages/ScenariosPage';
import { TimetablePage } from './pages/TimetablePage';
import { TodayPage } from './pages/TodayPage';
import { UploadsPage } from './pages/UploadsPage';
import { VideosPage } from './pages/VideosPage';

const VALID_ROUTES: RoutePath[] = [
  '/',
  '/assistant',
  '/plan',
  '/timetable',
  '/videos',
  '/notes',
  '/scenarios',
  '/uploads',
];

function parseLocation(): { route: RoutePath; search: RouteSearch } {
  const rawPath = window.location.pathname as RoutePath;
  const route = VALID_ROUTES.includes(rawPath) ? rawPath : '/';
  const params = new URLSearchParams(window.location.search);
  return {
    route,
    search: {
      q: params.get('q') || undefined,
      concept: params.get('concept') || undefined,
      subject: params.get('subject') || undefined,
    },
  };
}

function WorkspaceRouter() {
  const [loc, setLoc] = useState(parseLocation);

  useEffect(() => {
    const onPop = () => setLoc(parseLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (to: RoutePath, search?: RouteSearch) => {
    const params = new URLSearchParams();
    if (search?.q) params.set('q', search.q);
    if (search?.concept) params.set('concept', search.concept);
    if (search?.subject) params.set('subject', search.subject);
    const qs = params.toString();
    const url = qs ? `${to}?${qs}` : to;
    window.history.pushState({}, '', url);
    setLoc({ route: to, search: search || {} });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <AppShell route={loc.route} onNavigate={navigate}>
      {loc.route === '/' && <TodayPage onNavigate={navigate} />}
      {loc.route === '/assistant' && (
        <AssistantPage initialSearch={loc.search} onNavigate={navigate} />
      )}
      {loc.route === '/plan' && <PlanPage />}
      {loc.route === '/timetable' && <TimetablePage />}
      {loc.route === '/videos' && <VideosPage initialSearch={loc.search} />}
      {loc.route === '/notes' && <NotesPage initialSearch={loc.search} />}
      {loc.route === '/scenarios' && <ScenariosPage initialSearch={loc.search} />}
      {loc.route === '/uploads' && <UploadsPage onNavigate={navigate} />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <StudyProvider>
          <WorkspaceRouter />
        </StudyProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
