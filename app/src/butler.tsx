import { Client, type Event, type Method, type Methods, pair as pairWith, type Screen, type Status, type Task } from '@butler/shared';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as storage from './storage';

const random = (bytes: number) => Crypto.getRandomValues(new Uint8Array(bytes));

interface Butler {
  /** Undefined while loading, null before pairing. */
  computer: storage.Computer | null | undefined;
  status: Status;
  /** Null until the first list arrives. */
  tasks: Task[] | null;
  call<M extends Method>(method: M, params: Methods[M]['params']): Promise<Methods[M]['result']>;
  /** Calls back on every change of a task's screen. Returns a function that stops it. */
  onScreen(listener: (id: string, screen: Screen) => void): () => void;
  /** Removes the tasks that are over. */
  clear(): Promise<void>;
  pair(code: string): Promise<void>;
  forget(): Promise<void>;
}

const Context = createContext<Butler | null>(null);

export function useButler(): Butler {
  const butler = use(Context);
  if (!butler) throw new Error('useButler needs a ButlerProvider');
  return butler;
}

function upsert(tasks: Task[] | null, task: Task): Task[] {
  const known = tasks?.some(({ id }) => id === task.id);
  return known ? tasks!.map((old) => (old.id === task.id ? task : old)) : [task, ...(tasks ?? [])];
}

export function ButlerProvider({ children }: { children: ReactNode }) {
  const [computer, setComputer] = useState<storage.Computer | null>();
  const [status, setStatus] = useState<Status>('connecting');
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const client = useRef<Client | null>(null);
  const known = useRef(new Map<string, Task['state']>());
  const screenListeners = useRef(new Set<(id: string, screen: Screen) => void>());

  useEffect(() => {
    // Unreadable storage, for example after restoring a backup, means pairing again.
    storage.load().then(setComputer, () => setComputer(null));
  }, []);

  useEffect(() => {
    if (!computer) return;
    const onEvent = (event: Event) => {
      if (event.event === 'screen') {
        for (const listener of screenListeners.current) listener(event.id, event);
        return;
      }
      const { task } = event;
      const before = known.current.get(task.id);
      known.current.set(task.id, task.state);
      setTasks((old) => upsert(old, task));
      if (task.state === 'needs_input' && before !== 'needs_input' && Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
    };
    const current = new Client(computer, {
      random,
      onEvent,
      onStatus(next) {
        setStatus(next);
        // Events may have been missed while away. A failure here reconnects, which lists again.
        if (next === 'online') current.call('list', {}).then(setTasks, () => {});
      },
    });
    client.current = current;
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') current.check();
    });
    return () => {
      appState.remove();
      client.current = null;
      current.close();
      setTasks(null);
      setStatus('connecting');
    };
  }, [computer]);

  const call = useCallback<Butler['call']>(
    (method, params) => client.current?.call(method, params) ?? Promise.reject(new Error('Not connected to your computer')),
    [],
  );
  const onScreen = useCallback<Butler['onScreen']>((listener) => {
    screenListeners.current.add(listener);
    return () => void screenListeners.current.delete(listener);
  }, []);
  const clear = useCallback(async () => setTasks(await call('clear', {})), [call]);
  const pair = useCallback(async (code: string) => {
    const next = await pairWith(code, Platform.OS === 'android' ? `${Platform.constants.Brand} ${Platform.constants.Model}` : 'Browser', random);
    await storage.save(next);
    setComputer(next);
  }, []);
  const forget = useCallback(async () => {
    await storage.clear();
    setComputer(null);
  }, []);

  const value = useMemo(
    () => ({ computer, status, tasks, call, onScreen, clear, pair, forget }),
    [computer, status, tasks, call, onScreen, clear, pair, forget],
  );
  return <Context value={value}>{children}</Context>;
}
