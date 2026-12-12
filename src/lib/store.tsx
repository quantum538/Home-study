import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  ensureUserProfile,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import { toIsoDate } from './subjects';
import { useToast } from '../components/Toast';

export interface StudyPlanItem {
  id: string;
  title: string;
  subject: string;
  planDate: string;
  startTime: string;
  durationMinutes: number;
  focusNote?: string;
  status: 'pending' | 'done';
  createdAtMs: number;
}

export interface TimetableSlot {
  id: string;
  title: string;
  subject: string;
  day: number;
  startTime: string;
  durationMinutes: number;
  focusNote?: string;
  active: boolean;
  createdAtMs: number;
}

export interface StudyThread {
  id: string;
  title: string;
  subject: string;
  updatedAtMs: number;
}

export interface StudyMessage {
  id: string;
  threadId: string;
  role: 'user' | 'assistant';
  content: string;
  attachmentNames?: string[];
  diagramSvg?: string;
  createdAtMs: number;
}

export interface StudyNote {
  id: string;
  title: string;
  concept: string;
  subject: string;
  content: string;
  createdAtMs: number;
}

export interface LearnerNote {
  id: string;
  title: string;
  subject: string;
  fileName: string;
  kind: 'pdf' | 'image' | 'text';
  extractedText: string;
  chars: number;
  createdAtMs: number;
}

export interface SavedVideoCard {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  subject: string;
  concept: string;
  why: string;
  description: string;
  createdAtMs: number;
}

const GUEST_STORAGE_KEY = 'homestudy_guest_workspace_v1';
const REMINDER_ACK_KEY = 'homestudy_reminder_acks_v1';
const TIMETABLE_ACK_KEY = 'homestudy_timetable_acks_v1';

interface GuestData {
  planItems: StudyPlanItem[];
  timetableSlots: TimetableSlot[];
  threads: StudyThread[];
  messages: Record<string, StudyMessage[]>;
  studyNotes: StudyNote[];
  learnerNotes: LearnerNote[];
  savedVideos: SavedVideoCard[];
}

function emptyGuestData(): GuestData {
  return {
    planItems: [],
    timetableSlots: [],
    threads: [],
    messages: {},
    studyNotes: [],
    learnerNotes: [],
    savedVideos: [],
  };
}

function readGuestData(): GuestData {
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return emptyGuestData();
    return { ...emptyGuestData(), ...JSON.parse(raw) };
  } catch {
    return emptyGuestData();
  }
}

function writeGuestData(data: GuestData): void {
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function tsToMs(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val && typeof val === 'object' && 'toMillis' in val) {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

function isWithinReminderWindow(startTime: string, now = new Date()): boolean {
  const [h, m] = String(startTime || '').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return false;
  const startMins = h * 60 + m;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  return nowMins >= startMins && nowMins < startMins + 120;
}

function readAcks(key: string): Record<string, string> {
  try {
    return JSON.parse(window.localStorage.getItem(key) || '{}');
  } catch {
    return {};
  }
}

function writeAcks(key: string, ids: string[]): void {
  const today = toIsoDate();
  const current = readAcks(key);
  ids.forEach((id) => {
    current[id] = today;
  });
  try {
    window.localStorage.setItem(key, JSON.stringify(current));
  } catch {
    // ignore
  }
}

interface StudyContextValue {
  user: User | null;
  authReady: boolean;
  loadingData: boolean;
  planItems: StudyPlanItem[];
  timetableSlots: TimetableSlot[];
  threads: StudyThread[];
  studyNotes: StudyNote[];
  learnerNotes: LearnerNote[];
  savedVideos: SavedVideoCard[];
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  addPlanItems: (
    items: Array<Omit<StudyPlanItem, 'id' | 'createdAtMs'>>,
  ) => Promise<void>;
  updatePlanItem: (
    id: string,
    patch: Partial<Omit<StudyPlanItem, 'id' | 'createdAtMs'>>,
  ) => Promise<void>;
  deletePlanItem: (id: string) => Promise<void>;
  upsertTimetableSlot: (
    slot: Omit<TimetableSlot, 'id' | 'createdAtMs'> & { id?: string },
  ) => Promise<void>;
  deleteTimetableSlot: (id: string) => Promise<void>;
  loadThreadMessages: (threadId: string) => Promise<StudyMessage[]>;
  saveAssistantExchange: (params: {
    threadId: string | null;
    subject: string;
    question: string;
    answer: string;
    attachmentNames?: string[];
  }) => Promise<{ thread: StudyThread; messages: StudyMessage[] }>;
  appendDiagramMessage: (params: {
    threadId: string;
    concept: string;
    caption: string;
    svg: string;
  }) => Promise<StudyMessage>;
  deleteThread: (threadId: string) => Promise<void>;
  addStudyNote: (note: Omit<StudyNote, 'id' | 'createdAtMs'>) => Promise<StudyNote>;
  deleteStudyNote: (id: string) => Promise<void>;
  addLearnerNote: (note: Omit<LearnerNote, 'id' | 'createdAtMs'>) => Promise<LearnerNote>;
  deleteLearnerNote: (id: string) => Promise<void>;
  saveVideoCard: (card: Omit<SavedVideoCard, 'id' | 'createdAtMs'>) => Promise<SavedVideoCard>;
  deleteSavedVideo: (id: string) => Promise<void>;
}

const StudyContext = createContext<StudyContextValue | null>(null);

export function StudyProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(true);

  const [planItems, setPlanItems] = useState<StudyPlanItem[]>([]);
  const [timetableSlots, setTimetableSlots] = useState<TimetableSlot[]>([]);
  const [threads, setThreads] = useState<StudyThread[]>([]);
  const [studyNotes, setStudyNotes] = useState<StudyNote[]>([]);
  const [learnerNotes, setLearnerNotes] = useState<LearnerNote[]>([]);
  const [savedVideos, setSavedVideos] = useState<SavedVideoCard[]>([]);

  const loadFromGuest = useCallback(() => {
    const g = readGuestData();
    setPlanItems(g.planItems);
    setTimetableSlots(g.timetableSlots);
    setThreads(g.threads);
    setStudyNotes(g.studyNotes);
    setLearnerNotes(g.learnerNotes);
    setSavedVideos(g.savedVideos);
    setLoadingData(false);
  }, []);

  const loadFromFirestore = useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      const [planSnap, ttSnap, threadSnap, noteSnap, learnerSnap, videoSnap] =
        await Promise.all([
          getDocs(
            query(
              collection(db, 'users', uid, 'studyPlanItems'),
              where('ownerId', '==', uid),
              limit(150),
            ),
          ).catch((e) => handleFirestoreError(e, OperationType.LIST, `users/${uid}/studyPlanItems`)),
          getDocs(
            query(
              collection(db, 'users', uid, 'timetableSlots'),
              where('ownerId', '==', uid),
              limit(100),
            ),
          ).catch((e) => handleFirestoreError(e, OperationType.LIST, `users/${uid}/timetableSlots`)),
          getDocs(
            query(
              collection(db, 'users', uid, 'studyThreads'),
              where('ownerId', '==', uid),
              limit(40),
            ),
          ).catch((e) => handleFirestoreError(e, OperationType.LIST, `users/${uid}/studyThreads`)),
          getDocs(
            query(
              collection(db, 'users', uid, 'studyNotes'),
              where('ownerId', '==', uid),
              limit(40),
            ),
          ).catch((e) => handleFirestoreError(e, OperationType.LIST, `users/${uid}/studyNotes`)),
          getDocs(
            query(
              collection(db, 'users', uid, 'learnerNotes'),
              where('ownerId', '==', uid),
              limit(50),
            ),
          ).catch((e) => handleFirestoreError(e, OperationType.LIST, `users/${uid}/learnerNotes`)),
          getDocs(
            query(
              collection(db, 'users', uid, 'savedVideos'),
              where('ownerId', '==', uid),
              limit(40),
            ),
          ).catch((e) => handleFirestoreError(e, OperationType.LIST, `users/${uid}/savedVideos`)),
        ]);

      setPlanItems(
        planSnap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              title: String(x.title || ''),
              subject: String(x.subject || 'Biology'),
              planDate: String(x.planDate || toIsoDate()),
              startTime: String(x.startTime || '17:00'),
              durationMinutes: Number(x.durationMinutes || 45),
              focusNote: x.focusNote ? String(x.focusNote) : '',
              status: x.status === 'done' ? 'done' : 'pending',
              createdAtMs: tsToMs(x.createdAt),
            } as StudyPlanItem;
          })
          .sort((a, b) => `${a.planDate} ${a.startTime}`.localeCompare(`${b.planDate} ${b.startTime}`)),
      );

      setTimetableSlots(
        ttSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            title: String(x.title || ''),
            subject: String(x.subject || 'Biology'),
            day: Number(x.day ?? 1),
            startTime: String(x.startTime || '17:00'),
            durationMinutes: Number(x.durationMinutes || 45),
            focusNote: x.focusNote ? String(x.focusNote) : '',
            active: x.active !== false,
            createdAtMs: tsToMs(x.createdAt),
          };
        }),
      );

      setThreads(
        threadSnap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              title: String(x.title || 'Study question'),
              subject: String(x.subject || 'Biology'),
              updatedAtMs: tsToMs(x.updatedAt),
            };
          })
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
      );

      setStudyNotes(
        noteSnap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              title: String(x.title || ''),
              concept: String(x.concept || ''),
              subject: String(x.subject || 'Biology'),
              content: String(x.content || ''),
              createdAtMs: tsToMs(x.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs),
      );

      setLearnerNotes(
        learnerSnap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              title: String(x.title || ''),
              subject: String(x.subject || 'Biology'),
              fileName: String(x.fileName || ''),
              kind: (x.kind === 'pdf' || x.kind === 'image' ? x.kind : 'text') as
                | 'pdf'
                | 'image'
                | 'text',
              extractedText: String(x.extractedText || ''),
              chars: Number(x.chars || 0),
              createdAtMs: tsToMs(x.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs),
      );

      setSavedVideos(
        videoSnap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              videoId: String(x.videoId || ''),
              title: String(x.title || ''),
              channel: String(x.channel || ''),
              subject: String(x.subject || 'Biology'),
              concept: String(x.concept || ''),
              why: String(x.why || ''),
              description: String(x.description || ''),
              createdAtMs: tsToMs(x.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs),
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        try {
          await ensureUserProfile(nextUser);
          await loadFromFirestore(nextUser.uid);
        } catch (err) {
          console.error(err);
          toast.error('Cloud sync unavailable', 'Loaded your local workspace instead.');
          loadFromGuest();
        }
      } else {
        loadFromGuest();
      }
    });
    return unsub;
  }, [loadFromFirestore, loadFromGuest, toast]);

  const signIn = useCallback(async () => {
    try {
      await signInWithGoogle();
      toast.success('Signed in', 'Your study plan, timetable, and notes now sync to your account.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      toast.error('Could not sign in', msg);
    }
  }, [toast]);

  const signOut = useCallback(async () => {
    await signOutUser();
    toast.notify('Signed out', { description: 'Switched to local workspace.' });
  }, [toast]);

  // --- Reminder Engine ---
  const toastedIdsRef = useRef<Set<string>>(new Set());
  const pendingBrowserPlanIdsRef = useRef<Set<string>>(new Set());
  const pendingBrowserSlotIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const showBrowserNotif = (title: string, body: string, tag: string, onAck: () => void) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;
      const n = new Notification(title, { body, tag, requireInteraction: true });
      n.onclick = () => {
        window.focus();
        onAck();
        n.close();
      };
    };

    const checkReminders = () => {
      const today = toIsoDate();
      const todayDay = new Date().getDay();
      const planAcks = readAcks(REMINDER_ACK_KEY);
      const ttAcks = readAcks(TIMETABLE_ACK_KEY);

      planItems
        .filter(
          (item) =>
            item.status === 'pending' &&
            item.planDate === today &&
            isWithinReminderWindow(item.startTime) &&
            planAcks[item.id] !== today,
        )
        .forEach((item) => {
          if (document.hidden) {
            showBrowserNotif(
              `Study time: ${item.subject}`,
              `${item.title} · ${item.durationMinutes} minutes. Open Home Study to start.`,
              item.id,
              () => writeAcks(REMINDER_ACK_KEY, [item.id]),
            );
            pendingBrowserPlanIdsRef.current.add(item.id);
          } else if (!toastedIdsRef.current.has(item.id)) {
            toastedIdsRef.current.add(item.id);
            toast.notify(`Study time: ${item.subject}`, {
              description: `${item.title} · ${item.durationMinutes} min`,
              duration: 9000,
            });
          }
        });

      timetableSlots
        .filter(
          (slot) =>
            slot.active &&
            slot.day === todayDay &&
            isWithinReminderWindow(slot.startTime) &&
            ttAcks[slot.id] !== today,
        )
        .forEach((slot) => {
          const key = `slot-${slot.id}`;
          if (document.hidden) {
            showBrowserNotif(
              `Timetable: ${slot.subject}`,
              `${slot.title} · ${slot.startTime}. Open Home Study to start.`,
              key,
              () => writeAcks(TIMETABLE_ACK_KEY, [slot.id]),
            );
            pendingBrowserSlotIdsRef.current.add(slot.id);
          } else if (!toastedIdsRef.current.has(key)) {
            toastedIdsRef.current.add(key);
            toast.notify(`Timetable: ${slot.subject}`, {
              description: `${slot.title} · ${slot.startTime}`,
              duration: 9000,
            });
          }
        });
    };

    const onVisibility = () => {
      if (!document.hidden) {
        if (pendingBrowserPlanIdsRef.current.size) {
          writeAcks(REMINDER_ACK_KEY, [...pendingBrowserPlanIdsRef.current]);
          pendingBrowserPlanIdsRef.current.clear();
        }
        if (pendingBrowserSlotIdsRef.current.size) {
          writeAcks(TIMETABLE_ACK_KEY, [...pendingBrowserSlotIdsRef.current]);
          pendingBrowserSlotIdsRef.current.clear();
        }
        checkReminders();
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 45000);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [planItems, timetableSlots, toast]);

  // --- CRUD Operations ---
  const addPlanItems = useCallback(
    async (items: Array<Omit<StudyPlanItem, 'id' | 'createdAtMs'>>) => {
      const now = Date.now();
      const created: StudyPlanItem[] = items.map((item, idx) => ({
        ...item,
        id: makeId(`plan${idx}`),
        title: item.title.trim().slice(0, 140),
        subject: item.subject.trim().slice(0, 80),
        durationMinutes: Math.max(10, Math.min(240, Math.round(item.durationMinutes))),
        focusNote: (item.focusNote || '').trim().slice(0, 500),
        createdAtMs: now,
      }));

      setPlanItems((prev) =>
        [...prev, ...created].sort((a, b) =>
          `${a.planDate} ${a.startTime}`.localeCompare(`${b.planDate} ${b.startTime}`),
        ),
      );

      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          const batch = writeBatch(db);
          created.forEach((item) => {
            const ref = doc(db, 'users', uid, 'studyPlanItems', item.id);
            batch.set(ref, {
              ownerId: uid,
              title: item.title,
              subject: item.subject,
              planDate: item.planDate,
              startTime: item.startTime,
              durationMinutes: item.durationMinutes,
              ...(item.focusNote ? { focusNote: item.focusNote } : {}),
              status: item.status,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}/studyPlanItems`);
        }
      } else {
        const g = readGuestData();
        g.planItems = [...g.planItems, ...created];
        writeGuestData(g);
      }
    },
    [user],
  );

  const updatePlanItem = useCallback(
    async (id: string, patch: Partial<Omit<StudyPlanItem, 'id' | 'createdAtMs'>>) => {
      setPlanItems((prev) =>
        prev
          .map((item) => (item.id === id ? { ...item, ...patch } : item))
          .sort((a, b) =>
            `${a.planDate} ${a.startTime}`.localeCompare(`${b.planDate} ${b.startTime}`),
          ),
      );

      if (user?.emailVerified) {
        const uid = user.uid;
        const path = `users/${uid}/studyPlanItems/${id}`;
        try {
          const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
          if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 140);
          if (patch.subject !== undefined) payload.subject = patch.subject.trim().slice(0, 80);
          if (patch.planDate !== undefined) payload.planDate = patch.planDate;
          if (patch.startTime !== undefined) payload.startTime = patch.startTime;
          if (patch.durationMinutes !== undefined) {
            payload.durationMinutes = Math.max(
              10,
              Math.min(240, Math.round(patch.durationMinutes)),
            );
          }
          if (patch.focusNote !== undefined) {
            payload.focusNote = patch.focusNote.trim().slice(0, 500);
          }
          if (patch.status !== undefined) payload.status = patch.status;
          await updateDoc(doc(db, 'users', uid, 'studyPlanItems', id), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        const g = readGuestData();
        g.planItems = g.planItems.map((i) => (i.id === id ? { ...i, ...patch } : i));
        writeGuestData(g);
      }
    },
    [user],
  );

  const deletePlanItem = useCallback(
    async (id: string) => {
      setPlanItems((prev) => prev.filter((item) => item.id !== id));
      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await deleteDoc(doc(db, 'users', uid, 'studyPlanItems', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/studyPlanItems/${id}`);
        }
      } else {
        const g = readGuestData();
        g.planItems = g.planItems.filter((i) => i.id !== id);
        writeGuestData(g);
      }
    },
    [user],
  );

  const upsertTimetableSlot = useCallback(
    async (slot: Omit<TimetableSlot, 'id' | 'createdAtMs'> & { id?: string }) => {
      const id = slot.id || makeId('slot');
      const normalized: TimetableSlot = {
        id,
        title: slot.title.trim().slice(0, 140),
        subject: slot.subject.trim().slice(0, 80),
        day: Math.max(0, Math.min(6, Math.round(Number(slot.day)))),
        startTime: slot.startTime,
        durationMinutes: Math.max(10, Math.min(240, Math.round(Number(slot.durationMinutes) || 45))),
        focusNote: (slot.focusNote || '').trim().slice(0, 500),
        active: slot.active !== false,
        createdAtMs: Date.now(),
      };

      setTimetableSlots((prev) => {
        const exists = prev.some((s) => s.id === id);
        return exists ? prev.map((s) => (s.id === id ? normalized : s)) : [...prev, normalized];
      });

      if (user?.emailVerified) {
        const uid = user.uid;
        const path = `users/${uid}/timetableSlots/${id}`;
        try {
          if (slot.id) {
            await updateDoc(doc(db, 'users', uid, 'timetableSlots', id), {
              title: normalized.title,
              subject: normalized.subject,
              day: normalized.day,
              startTime: normalized.startTime,
              durationMinutes: normalized.durationMinutes,
              focusNote: normalized.focusNote || '',
              active: normalized.active,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'users', uid, 'timetableSlots', id), {
              ownerId: uid,
              title: normalized.title,
              subject: normalized.subject,
              day: normalized.day,
              startTime: normalized.startTime,
              durationMinutes: normalized.durationMinutes,
              ...(normalized.focusNote ? { focusNote: normalized.focusNote } : {}),
              active: normalized.active,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      } else {
        const g = readGuestData();
        const exists = g.timetableSlots.some((s) => s.id === id);
        g.timetableSlots = exists
          ? g.timetableSlots.map((s) => (s.id === id ? normalized : s))
          : [...g.timetableSlots, normalized];
        writeGuestData(g);
      }
    },
    [user],
  );

  const deleteTimetableSlot = useCallback(
    async (id: string) => {
      setTimetableSlots((prev) => prev.filter((s) => s.id !== id));
      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await deleteDoc(doc(db, 'users', uid, 'timetableSlots', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/timetableSlots/${id}`);
        }
      } else {
        const g = readGuestData();
        g.timetableSlots = g.timetableSlots.filter((s) => s.id !== id);
        writeGuestData(g);
      }
    },
    [user],
  );

  const loadThreadMessages = useCallback(
    async (threadId: string): Promise<StudyMessage[]> => {
      if (user?.emailVerified) {
        const uid = user.uid;
        const path = `users/${uid}/studyThreads/${threadId}/messages`;
        try {
          const snap = await getDocs(
            query(
              collection(db, 'users', uid, 'studyThreads', threadId, 'messages'),
              where('ownerId', '==', uid),
              orderBy('createdAt', 'asc'),
              limit(100),
            ),
          );
          return snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              threadId,
              role: x.role === 'assistant' ? 'assistant' : 'user',
              content: String(x.content || ''),
              attachmentNames: Array.isArray(x.attachmentNames) ? x.attachmentNames : undefined,
              diagramSvg: x.diagramSvg ? String(x.diagramSvg) : undefined,
              createdAtMs: tsToMs(x.createdAt),
            };
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      }
      const g = readGuestData();
      return g.messages[threadId] || [];
    },
    [user],
  );

  const saveAssistantExchange = useCallback(
    async (params: {
      threadId: string | null;
      subject: string;
      question: string;
      answer: string;
      attachmentNames?: string[];
    }): Promise<{ thread: StudyThread; messages: StudyMessage[] }> => {
      const now = Date.now();
      const threadId = params.threadId || makeId('thread');
      const existingThread = threads.find((t) => t.id === threadId);
      const thread: StudyThread = {
        id: threadId,
        title: existingThread?.title || params.question.trim().slice(0, 80) || 'Study question',
        subject: params.subject,
        updatedAtMs: now,
      };

      const userMsg: StudyMessage = {
        id: makeId('msgU'),
        threadId,
        role: 'user',
        content: params.question.trim().slice(0, 24000),
        attachmentNames: params.attachmentNames?.slice(0, 5),
        createdAtMs: now,
      };

      const assistantMsg: StudyMessage = {
        id: makeId('msgA'),
        threadId,
        role: 'assistant',
        content: params.answer.trim().slice(0, 24000),
        createdAtMs: now + 1,
      };

      setThreads((prev) => [thread, ...prev.filter((t) => t.id !== threadId)]);

      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          const threadRef = doc(db, 'users', uid, 'studyThreads', threadId);
          if (existingThread) {
            await updateDoc(threadRef, {
              title: thread.title,
              subject: thread.subject,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(threadRef, {
              ownerId: uid,
              title: thread.title,
              subject: thread.subject,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          await setDoc(
            doc(db, 'users', uid, 'studyThreads', threadId, 'messages', userMsg.id),
            {
              ownerId: uid,
              threadId,
              role: 'user',
              content: userMsg.content,
              ...(userMsg.attachmentNames?.length
                ? { attachmentNames: userMsg.attachmentNames }
                : {}),
              createdAt: serverTimestamp(),
            },
          );

          await setDoc(
            doc(db, 'users', uid, 'studyThreads', threadId, 'messages', assistantMsg.id),
            {
              ownerId: uid,
              threadId,
              role: 'assistant',
              content: assistantMsg.content,
              createdAt: serverTimestamp(),
            },
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}/studyThreads/${threadId}`);
        }
      } else {
        const g = readGuestData();
        g.threads = [thread, ...g.threads.filter((t) => t.id !== threadId)];
        g.messages[threadId] = [...(g.messages[threadId] || []), userMsg, assistantMsg];
        writeGuestData(g);
      }

      return { thread, messages: [userMsg, assistantMsg] };
    },
    [threads, user],
  );

  const appendDiagramMessage = useCallback(
    async (params: {
      threadId: string;
      concept: string;
      caption: string;
      svg: string;
    }): Promise<StudyMessage> => {
      const msg: StudyMessage = {
        id: makeId('msgD'),
        threadId: params.threadId,
        role: 'assistant',
        content: params.caption || `Concept diagram for: ${params.concept}`,
        diagramSvg: params.svg.slice(0, 78000),
        createdAtMs: Date.now(),
      };

      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await setDoc(
            doc(db, 'users', uid, 'studyThreads', params.threadId, 'messages', msg.id),
            {
              ownerId: uid,
              threadId: params.threadId,
              role: 'assistant',
              content: msg.content,
              diagramSvg: msg.diagramSvg,
              createdAt: serverTimestamp(),
            },
          );
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.CREATE,
            `users/${uid}/studyThreads/${params.threadId}/messages/${msg.id}`,
          );
        }
      } else {
        const g = readGuestData();
        g.messages[params.threadId] = [...(g.messages[params.threadId] || []), msg];
        writeGuestData(g);
      }

      return msg;
    },
    [user],
  );

  const deleteThread = useCallback(
    async (threadId: string) => {
      setThreads((prev) => prev.filter((t) => t.id !== threadId));
      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await deleteDoc(doc(db, 'users', uid, 'studyThreads', threadId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/studyThreads/${threadId}`);
        }
      } else {
        const g = readGuestData();
        g.threads = g.threads.filter((t) => t.id !== threadId);
        delete g.messages[threadId];
        writeGuestData(g);
      }
    },
    [user],
  );

  const addStudyNote = useCallback(
    async (note: Omit<StudyNote, 'id' | 'createdAtMs'>): Promise<StudyNote> => {
      const created: StudyNote = {
        id: makeId('note'),
        title: note.title.trim().slice(0, 160),
        concept: note.concept.trim().slice(0, 160),
        subject: note.subject.trim().slice(0, 80),
        content: note.content.trim().slice(0, 29000),
        createdAtMs: Date.now(),
      };
      setStudyNotes((prev) => [created, ...prev]);

      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await setDoc(doc(db, 'users', uid, 'studyNotes', created.id), {
            ownerId: uid,
            title: created.title,
            concept: created.concept,
            subject: created.subject,
            content: created.content,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${uid}/studyNotes/${created.id}`);
        }
      } else {
        const g = readGuestData();
        g.studyNotes = [created, ...g.studyNotes];
        writeGuestData(g);
      }

      return created;
    },
    [user],
  );

  const deleteStudyNote = useCallback(
    async (id: string) => {
      setStudyNotes((prev) => prev.filter((n) => n.id !== id));
      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await deleteDoc(doc(db, 'users', uid, 'studyNotes', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/studyNotes/${id}`);
        }
      } else {
        const g = readGuestData();
        g.studyNotes = g.studyNotes.filter((n) => n.id !== id);
        writeGuestData(g);
      }
    },
    [user],
  );

  const addLearnerNote = useCallback(
    async (note: Omit<LearnerNote, 'id' | 'createdAtMs'>): Promise<LearnerNote> => {
      const created: LearnerNote = {
        id: makeId('lnote'),
        title: note.title.trim().slice(0, 160),
        subject: note.subject.trim().slice(0, 80),
        fileName: note.fileName.trim().slice(0, 180),
        kind: note.kind,
        extractedText: note.extractedText.slice(0, 39000),
        chars: Math.min(100000, Math.max(0, Math.round(note.chars))),
        createdAtMs: Date.now(),
      };
      setLearnerNotes((prev) => [created, ...prev]);

      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await setDoc(doc(db, 'users', uid, 'learnerNotes', created.id), {
            ownerId: uid,
            title: created.title,
            subject: created.subject,
            fileName: created.fileName,
            kind: created.kind,
            extractedText: created.extractedText,
            chars: created.chars,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${uid}/learnerNotes/${created.id}`);
        }
      } else {
        const g = readGuestData();
        g.learnerNotes = [created, ...g.learnerNotes];
        writeGuestData(g);
      }

      return created;
    },
    [user],
  );

  const deleteLearnerNote = useCallback(
    async (id: string) => {
      setLearnerNotes((prev) => prev.filter((n) => n.id !== id));
      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await deleteDoc(doc(db, 'users', uid, 'learnerNotes', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/learnerNotes/${id}`);
        }
      } else {
        const g = readGuestData();
        g.learnerNotes = g.learnerNotes.filter((n) => n.id !== id);
        writeGuestData(g);
      }
    },
    [user],
  );

  const saveVideoCard = useCallback(
    async (card: Omit<SavedVideoCard, 'id' | 'createdAtMs'>): Promise<SavedVideoCard> => {
      const id = makeId('vid');
      const created: SavedVideoCard = {
        id,
        videoId: card.videoId.slice(0, 32),
        title: card.title.slice(0, 200),
        channel: card.channel.slice(0, 120),
        subject: card.subject.slice(0, 80),
        concept: card.concept.slice(0, 160),
        why: card.why.slice(0, 600),
        description: card.description.slice(0, 1000),
        createdAtMs: Date.now(),
      };
      setSavedVideos((prev) => [created, ...prev.filter((v) => v.videoId !== created.videoId)]);

      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await setDoc(doc(db, 'users', uid, 'savedVideos', id), {
            ownerId: uid,
            videoId: created.videoId,
            title: created.title,
            channel: created.channel,
            subject: created.subject,
            concept: created.concept,
            why: created.why,
            description: created.description,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${uid}/savedVideos/${id}`);
        }
      } else {
        const g = readGuestData();
        g.savedVideos = [created, ...g.savedVideos.filter((v) => v.videoId !== created.videoId)];
        writeGuestData(g);
      }

      return created;
    },
    [user],
  );

  const deleteSavedVideo = useCallback(
    async (id: string) => {
      setSavedVideos((prev) => prev.filter((v) => v.id !== id));
      if (user?.emailVerified) {
        const uid = user.uid;
        try {
          await deleteDoc(doc(db, 'users', uid, 'savedVideos', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/savedVideos/${id}`);
        }
      } else {
        const g = readGuestData();
        g.savedVideos = g.savedVideos.filter((v) => v.id !== id);
        writeGuestData(g);
      }
    },
    [user],
  );

  return (
    <StudyContext.Provider
      value={{
        user,
        authReady,
        loadingData,
        planItems,
        timetableSlots,
        threads,
        studyNotes,
        learnerNotes,
        savedVideos,
        signIn,
        signOut,
        addPlanItems,
        updatePlanItem,
        deletePlanItem,
        upsertTimetableSlot,
        deleteTimetableSlot,
        loadThreadMessages,
        saveAssistantExchange,
        appendDiagramMessage,
        deleteThread,
        addStudyNote,
        deleteStudyNote,
        addLearnerNote,
        deleteLearnerNote,
        saveVideoCard,
        deleteSavedVideo,
      }}
    >
      {children}
    </StudyContext.Provider>
  );
}

export function useStudy(): StudyContextValue {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudy must be used within StudyProvider');
  return ctx;
}
