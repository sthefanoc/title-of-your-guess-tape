import { useState, useEffect, useRef } from 'react';
import { ModalDialog } from './ModalDialog';

interface Prompt extends Event {
  prompt(): Promise<{ outcome: string }>;
}
export function appleMobile(agent: string, touch: number) {
  return /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touch > 1);
}
const button =
  'touch-target min-h-12 rounded bg-precinct-navy px-4 py-2 text-base font-bold text-precinct-evidence disabled:opacity-70';
const localKey = 'guess-tape-local';
function stored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function localAlarm(reg: ServiceWorkerRegistration) {
  let timer: number;
  function check() {
    clearTimeout(timer);
    const now = new Date(),
      date = now.toDateString();
    if (stored(localKey) !== 'yes' || Notification.permission !== 'granted') return;
    if (now.getHours() === 9 && now.getMinutes() < 30 && stored(localKey + '-date') !== date) {
      try {
        localStorage.setItem(localKey + '-date', date);
        void reg
          .showNotification('99th Precinct • Morning Briefing', {
            body: 'Your daily case is ready, detective.',
            icon: '/icon192.png',
            badge: '/badge.png',
            tag: 'morning-case',
          })
          .catch(() => {});
      } catch {
        return;
      }
    }
    const next = new Date(now);
    next.setHours(9, 0, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    timer = window.setTimeout(check, next.getTime() - now.getTime());
  }
  check();
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('focus', check);
    document.removeEventListener('visibilitychange', check);
  };
}
async function sync(sub: PushSubscription, method = 'POST') {
  const { endpoint, keys } = sub.toJSON();
  const response = await fetch('/api/push/subscribe', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint,
      keys,
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok || (await response.json()).active !== (method === 'POST')) throw Error();
}
function matches(sub: PushSubscription, key: string) {
  const raw = sub.options.applicationServerKey;
  return (
    raw &&
    btoa(String.fromCharCode(...new Uint8Array(raw)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '') === key
  );
}
export function Preferences() {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState<Prompt>();
  const [installed, setInstalled] = useState(
    () =>
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone,
  );
  const [installNote, note] = useState('');
  const [update, setUpdate] = useState(false);
  const [reg, setReg] = useState<ServiceWorkerRegistration>();
  const [subscription, setSub] = useState<PushSubscription | null>(null);
  const [key, setKey] = useState('');
  const [local, setLocal] = useState(() => stored(localKey) === 'yes');
  const [message, say] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const ios = appleMobile(navigator.userAgent, navigator.maxTouchPoints);
  const supported = 'Notification' in window && 'serviceWorker' in navigator && (!ios || installed);
  const denied = supported && Notification.permission === 'denied';

  useEffect(() => {
    function capture(e: Event) {
      e.preventDefault();
      setPrompt(e as Prompt);
    }
    function done() {
      setInstalled(true);
      setPrompt(undefined);
    }
    function ready() {
      void navigator.serviceWorker
        ?.getRegistration()
        ?.then((r) => setReg(r?.active ? r : undefined))
        .catch(() => {});
    }
    function waiting() {
      setUpdate(true);
    }
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', done);
    window.addEventListener('case-ready', ready);
    window.addEventListener('case-update', waiting);
    if (supported) ready();
    return () => {
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', done);
      window.removeEventListener('case-ready', ready);
      window.removeEventListener('case-update', waiting);
    };
  }, [supported]);

  useEffect(() => {
    if (local && reg && supported && !subscription && !denied) return localAlarm(reg);
  }, [local, reg, supported, subscription, denied]);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await action();
    } catch {
      say(
        'Could not confirm the change. Check permissions and connectivity, then reopen preferences to retry.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!reg || !supported || (!open && !reg.pushManager)) return;
    function refresh() {
      if (!reg) return;
      void run(async () => {
        setKey('');
        const sub = (await reg.pushManager?.getSubscription()) ?? null;
        if (!open && !sub) {
          setSub(null);
          return;
        }
        setSub(sub);
        if (sub && stored(localKey) === 'yes') {
          localStorage.removeItem(localKey);
          setLocal(false);
        }
        if (!reg.pushManager || Notification.permission === 'denied') {
          say('Background push unavailable.');
          return;
        }
        const res = await fetch('/api/push/config', { signal: AbortSignal.timeout(8000) });
        if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) {
          say('Background service unavailable.');
          return;
        }
        const value = (await res.json()).key;
        if (typeof value !== 'string' || !/^B[\w-]{86}$/.test(value)) {
          say('Invalid service key.');
          return;
        }
        setKey(value);
        if (!sub) {
          say('No background subscription.');
          return;
        }
        if (!matches(sub, value) || (sub.expirationTime && sub.expirationTime <= Date.now())) {
          say('Subscription expired or key changed. Disable and enable again.');
          return;
        }
        if (Notification.permission !== 'granted') {
          say('Permission changed. Disable and enable again.');
        } else {
          await sync(sub);
          say('Background briefing active.');
        }
      });
    }
    refresh();
    window.addEventListener('online', refresh);
    function resume() {
      if (!document.hidden) refresh();
    }
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', refresh);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [reg, supported, open, denied]);

  function enable(background: boolean) {
    void run(async () => {
      if (!reg) return;
      say('Enabling briefing…');
      if (
        Notification.permission !== 'granted' &&
        (await Notification.requestPermission()) !== 'granted'
      ) {
        say('Permission was not granted.');
        return;
      }
      if (!background) {
        localStorage.setItem(localKey, 'yes');
        setLocal(true);
        say('Local briefing enabled.');
        return;
      }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      setSub(sub);
      await sync(sub);
      say('Background briefing active.');
    });
  }
  function disable() {
    void run(async () => {
      say('Disabling…');
      if (subscription) {
        let removed = true;
        try {
          await sync(subscription, 'DELETE');
        } catch {
          removed = false;
        }
        if (!(await subscription.unsubscribe()) && (await reg?.pushManager.getSubscription()))
          throw Error();
        setSub(null);
        if (!removed) {
          say('Browser unsubscribed. Server removal unconfirmed.');
          return;
        }
      }
      if (local) {
        localStorage.removeItem(localKey);
        setLocal(false);
      }
      say('Briefing off.');
    });
  }
  return (
    <>
      <div>
        <button
          className="touch-target min-h-12 px-3 text-base font-bold text-precinct-navy underline"
          onClick={() => setOpen(true)}
        >
          Detective Preferences
        </button>
      </div>
      {update && <p>Update ready. Close all game tabs to apply it.</p>}
      <ModalDialog
        heading="h2"
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Detective Preferences"
        eyebrow="99th Precinct • Desk settings"
      >
        <div className="space-y-3 text-base text-precinct-navy">
          <h3 className="text-xl font-bold">Install Case Files</h3>
          {installed ? (
            <p>Installed on this device.</p>
          ) : prompt ? (
            <button
              className={button}
              onClick={async () => {
                setPrompt(undefined);
                try {
                  const choice = await prompt.prompt();
                  note(
                    choice?.outcome === 'accepted'
                      ? 'Installation accepted.'
                      : 'Install later from your browser menu.',
                  );
                } catch {
                  note('Use your browser menu to install.');
                }
              }}
            >
              Install game
            </button>
          ) : (
            <p>
              {ios
                ? 'In Safari, tap Share → Add to Home Screen, enable Open as Web App if shown, then tap Add. Launch from that icon for notifications on iOS or iPadOS 16.4+.'
                : 'Look for Install or Add to Home Screen in your browser menu, or File → Add to Dock in Safari. Some browsers only offer bookmarks.'}{' '}
              You can always play here.
            </p>
          )}
          <p role="status">{installNote}</p>
          <h3 className="text-xl font-bold">Morning Briefing</h3>
          <p>
            Get a spoiler-free case reminder around 9 AM local time. Delivery depends on your
            browser, OS and connection. Disable here anytime.
          </p>
          <p>
            Background delivery stores your push address, encryption keys, time zone and delivery
            status on Cloudflare. Your guesses stay here.
          </p>
          {!supported || !reg ? (
            <p>Notifications unavailable here. Try the installed game online.</p>
          ) : (
            <>
              <p>
                {denied
                  ? 'Notifications blocked. Change site permissions in browser or device settings.'
                  : 'Notification permission: ' +
                    (Notification.permission === 'default' ? 'undecided' : Notification.permission)}
              </p>
              {local && <p>Local only — the game must stay open and awake.</p>}
              {subscription || local ? (
                <button disabled={busy} className={button} onClick={disable}>
                  Disable {subscription ? 'background' : 'local'} briefing
                </button>
              ) : (
                !denied && (
                  <div className="flex flex-wrap gap-2">
                    {key && (
                      <button className={button} disabled={busy} onClick={() => enable(true)}>
                        Enable background briefing
                      </button>
                    )}
                    <button className={button} disabled={busy} onClick={() => enable(false)}>
                      Enable only while open and awake
                    </button>
                  </div>
                )
              )}
            </>
          )}
          <p role="status">{message}</p>
        </div>
      </ModalDialog>
    </>
  );
}
