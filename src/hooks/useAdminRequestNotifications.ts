import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { AdminRequestNotification, notificationDescription, requestUrl, RequestKind, unseenRequests } from '@/lib/adminNotifications';
import { playNotificationSound, unlockNotificationAudio } from '@/lib/notificationAudio';

function readPreference(key: string) {
  try { return localStorage.getItem(key) === 'true'; } catch { return false; }
}

export function useAdminRequestNotifications() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<AdminRequestNotification[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );
  const [nativeEnabled, setNativeEnabled] = useState(false);
  const [connected, setConnected] = useState(false);
  const soundRef = useRef(false);
  const nativeRef = useRef(false);
  const preferenceKey = `cti-notification-preferences:${user?.id || ''}`;

  useEffect(() => {
    const sound = readPreference(`${preferenceKey}:sound`);
    const native = readPreference(`${preferenceKey}:native`);
    soundRef.current = sound; nativeRef.current = native;
    setSoundEnabled(sound); setNativeEnabled(native); setAudioReady(false);
  }, [preferenceKey]);

  const openRequest = useCallback((kind: RequestKind, id: string) => {
    navigate(requestUrl(kind, id));
  }, [navigate]);

  useEffect(() => {
    if (!isAdmin || !user) { setRequests([]); setConnected(false); return; }
    let cancelled = false;
    let initialized = false;
    let fetching = false;
    let dirty = false;
    let lastFetched = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscribed = false;
    const seen = new Set<string>();
    const alerts = new Map<string, Notification>();
    const ledgerKey = `cti-request-alerts:${user.id}`;
    const readLedger = () => {
      try {
        const ids: unknown = JSON.parse(localStorage.getItem(ledgerKey) || '[]');
        if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'string') seen.add(id);
      } catch { /* Storage unavailable: in-memory deduplication still works. */ }
    };
    const saveLedger = () => {
      try { localStorage.setItem(ledgerKey, JSON.stringify([...seen].slice(-1000))); } catch { /* optional */ }
    };
    readLedger();
    const alert = async (n: AdminRequestNotification) => {
      const deliver = () => {
        readLedger();
        if (cancelled || seen.has(n.id)) return;
        seen.add(n.id); saveLedger();
        toast(n.kind === 'ticket' ? 'Novo chamado' : 'Nova reunião', {
          id: `request-${n.id}`, description: notificationDescription(n),
          action: { label: 'Abrir', onClick: () => openRequest(n.kind, n.request_id) },
        });
        if (soundRef.current) playNotificationSound(n.kind);
        if (nativeRef.current && typeof Notification !== 'undefined' && Notification.permission === 'granted' &&
          (document.visibilityState === 'hidden' || !document.hasFocus())) {
          try {
            const notification = new Notification(n.kind === 'ticket' ? 'CTIChamados — Novo chamado' : 'CTIChamados — Nova reunião', {
              body: notificationDescription(n), icon: '/favicon.svg', tag: `cti-request-${n.id}`,
            });
            alerts.set(n.id, notification);
            notification.onclick = () => { window.focus(); openRequest(n.kind, n.request_id); notification.close(); };
            notification.onclose = () => alerts.delete(n.id);
          } catch { /* Native notifications can be denied by the OS. */ }
        }
      };
      // Serialize across this administrator's tabs where Web Locks is available.
      if (navigator.locks) await navigator.locks.request(ledgerKey, deliver);
      else deliver();
    };
    const load = async () => {
      if (cancelled) return;
      if (fetching) { dirty = true; return; }
      fetching = true;
      try {
        const { data, error } = await supabase.from('admin_request_notifications')
          .select('*').is('read_at', null).order('created_at', { ascending: false });
        if (cancelled || error) return;
        const rows = (data || []) as AdminRequestNotification[];
        const newRows = unseenRequests(rows, seen, initialized);
        if (!initialized) {
          rows.forEach(row => seen.add(row.id)); saveLedger(); initialized = true;
        }
        setRequests(rows); lastFetched = Date.now();
        const unreadIds = new Set(rows.map(row => row.id));
        for (const [id, native] of alerts) if (!unreadIds.has(id)) { native.close(); alerts.delete(id); }
        for (const row of newRows.reverse()) void alert(row).catch(() => {});
      } finally {
        fetching = false;
        if (dirty && !cancelled) { dirty = false; schedule(); }
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void load(); }, 150);
    };
    const channel = supabase.channel(`admin-requests:${user.id}`, { config: { private: true } })
      .on('broadcast', { event: 'requests_changed' }, schedule);
    void supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel.subscribe(status => {
        if (cancelled) return;
        setConnected(status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED') {
          if (subscribed || (!fetching && Date.now() - lastFetched > 10_000)) schedule();
          subscribed = true;
        }
      });
    }).catch(() => {});
    void load();
    const resync = () => { if (typeof Notification !== 'undefined') setPermission(Notification.permission); schedule(); };
    window.addEventListener('focus', resync);
    window.addEventListener('online', resync);
    return () => {
      cancelled = true; clearTimeout(timer);
      window.removeEventListener('focus', resync); window.removeEventListener('online', resync);
      alerts.forEach(n => n.close());
      void supabase.removeChannel(channel);
    };
  }, [isAdmin, user?.id, openRequest]);

  const toggleSound = async () => {
    if (!isAdmin) return;
    const enabled = !soundEnabled;
    if (enabled && !await unlockNotificationAudio()) { toast.error('O navegador não conseguiu habilitar o áudio. Tente novamente.'); return; }
    soundRef.current = enabled; setSoundEnabled(enabled); setAudioReady(enabled);
    try { localStorage.setItem(`${preferenceKey}:sound`, String(enabled)); } catch { /* optional */ }
  };
  const testSound = async (kind: RequestKind) => {
    if (!isAdmin) return;
    const ready = await unlockNotificationAudio(); setAudioReady(ready);
    if (!ready || !playNotificationSound(kind)) toast.error('O navegador não conseguiu reproduzir o som.');
  };
  const toggleNative = async () => {
    if (!isAdmin || typeof Notification === 'undefined') return;
    try {
      const nextPermission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
      setPermission(nextPermission);
      const enabled = nextPermission === 'granted' && !nativeEnabled;
      nativeRef.current = enabled; setNativeEnabled(enabled);
      try { localStorage.setItem(`${preferenceKey}:native`, String(enabled)); } catch { /* optional */ }
    } catch { toast.error('Não foi possível habilitar os avisos do navegador.'); }
  };
  return { requests, openRequest, soundEnabled, audioReady, toggleSound, testSound, permission, nativeEnabled, toggleNative, connected };
}