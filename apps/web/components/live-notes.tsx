'use client';
/**
 * الإشعارات الفورية في الموقع (الجلسة 23):
 * • جرس الرأس بعدد غير المقروء، والضغط عليه يفتح قائمة منسدلة بآخر الإشعارات.
 * • كل إشعار جديد ينزل فوراً من أعلى الشاشة بشكل إشعارات الآيفون (أيقونة ساحة، العنوان، النص، «الآن»)،
 *   ويختفي بعد 6 ثوانٍ، ويُغلق بالسحب للأعلى أو بزر ×، والضغط عليه يفتح وجهته ويعلّمه مقروءاً.
 * الوصول: سؤال خفيف للخادم كل 4 ثوانٍ والصفحة ظاهرة (GET /me/notifications?after=<آخر رقم>)، وفوراً عند العودة للصفحة.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getTokens } from '@/lib/client';
import { relativeTime } from '@/lib/format';
import { pathOf, type Note } from '@/lib/notes';
import { Icon } from './icons';
import { Mark } from './mark';

const POLL_MS = 4000;
const SHOW_MS = 6000;
const LAST_KEY = 'saha_note_last';
/** حدث للصفحات المفتوحة (مثل صفحة الإشعارات) لتعيد التحميل */
export const NOTES_EVENT = 'saha:notes';

type Toast = Note & { key: number; leaving?: boolean };

function readLast(): number | null {
  try { const v = Number(localStorage.getItem(LAST_KEY)); return Number.isInteger(v) && v > 0 ? v : null; } catch { return null; }
}
function writeLast(id: number) {
  try { localStorage.setItem(LAST_KEY, String(id)); } catch { /* لا شيء */ }
}

export function LiveNotes() {
  const [unread, setUnread] = useState(0);
  const [signed, setSigned] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<Note[] | null>(null);
  const last = useRef<number | null>(null);
  const busy = useRef(false);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const panel = useRef<HTMLDivElement>(null);

  const dismiss = useCallback((key: number) => {
    const t = timers.current.get(key);
    if (t) clearTimeout(t);
    timers.current.delete(key);
    setToasts((xs) => xs.map((x) => (x.key === key ? { ...x, leaving: true } : x)));
    setTimeout(() => setToasts((xs) => xs.filter((x) => x.key !== key)), 320);
  }, []);

  const show = useCallback((items: Note[]) => {
    // الأقدم أولاً حتى يكون الأحدث في الأعلى؛ ثلاثة على الأكثر
    const fresh = [...items].sort((a, b) => a.id - b.id).slice(-3).map((n) => ({ ...n, key: n.id }));
    setToasts((xs) => [...xs.filter((x) => !fresh.some((f) => f.key === x.key)), ...fresh].slice(-3));
    for (const f of fresh) {
      if (timers.current.has(f.key)) continue;
      timers.current.set(f.key, setTimeout(() => dismiss(f.key), SHOW_MS));
    }
    try { navigator.vibrate?.(30); } catch { /* لا شيء */ }
  }, [dismiss]);

  const poll = useCallback(async () => {
    if (busy.current || document.visibilityState === 'hidden') return;
    if (!getTokens()) { setSigned(false); setUnread(0); return; }
    busy.current = true;
    try {
      if (last.current === null) {
        // أول سؤال: نقطة البداية. ما وصل أثناء الغياب (بعد آخر رقم محفوظ) يظهر إن كان خلال آخر 10 دقائق
        const saved = readLast();
        const r = await api<{ unread: number; items: Note[] }>(saved ? `/me/notifications?after=${saved}&limit=5` : '/me/notifications?after=0&limit=1');
        setSigned(true);
        setUnread(r.unread);
        const top = r.items[0]?.id ?? saved ?? 0;
        last.current = Math.max(top, saved ?? 0);
        writeLast(last.current);
        if (saved) {
          const missed = r.items.filter((n) => !n.readAt && Date.now() - new Date(n.createdAt).getTime() < 10 * 60_000);
          if (missed.length) show(missed);
        }
        return;
      }
      const r = await api<{ unread: number; items: Note[] }>(`/me/notifications?after=${last.current}&limit=5`);
      setSigned(true);
      setUnread(r.unread);
      if (r.items.length) {
        last.current = Math.max(last.current, ...r.items.map((n) => n.id));
        writeLast(last.current);
        show(r.items);
        setRecent(null);
        window.dispatchEvent(new CustomEvent(NOTES_EVENT));
      }
    } catch {
      /* الشبكة أو انتهاء الجلسة: نحاول في الدورة التالية */
    } finally {
      busy.current = false;
    }
  }, [show]);

  useEffect(() => {
    void poll();
    const t = setInterval(() => void poll(), POLL_MS);
    const vis = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('focus', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); window.removeEventListener('focus', vis); };
  }, [poll]);

  // إغلاق القائمة المنسدلة بالنقر خارجها أو Esc
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!panel.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open]);

  const go = async (n: Note) => {
    if (!n.readAt) {
      await api(`/me/notifications/${n.id}/read`, { method: 'POST' }).catch(() => undefined);
      setUnread((u) => Math.max(0, u - 1));
    }
    window.location.href = pathOf(n.data) ?? '/notifications';
  };

  const toggle = async () => {
    if (!signed) { window.location.href = '/notifications'; return; }
    const next = !open;
    setOpen(next);
    if (next) {
      setRecent(null);
      try { setRecent((await api<{ unread: number; items: Note[] }>('/me/notifications?limit=6')).items); } catch { setRecent([]); }
    }
  };

  const readAll = async () => {
    await api('/me/notifications/read-all', { method: 'POST' }).catch(() => undefined);
    setUnread(0);
    setRecent((xs) => xs?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? null);
    window.dispatchEvent(new CustomEvent(NOTES_EVENT));
  };

  return (
    <>
      <div className="nd-wrap" ref={panel}>
        <button type="button" className={`icon-btn nd-bell${unread ? ' has' : ''}`} onClick={() => void toggle()}
          aria-label={unread ? `الإشعارات، ${unread} غير مقروءة` : 'الإشعارات'} aria-expanded={open} aria-haspopup="dialog">
          <Icon name="bell" size={20} />
          {unread > 0 && <span className="nd-count num">{unread > 9 ? '9+' : unread}</span>}
        </button>
        {open && (
          <div className="nd-panel" role="dialog" aria-label="آخر الإشعارات">
            <div className="nd-panel-head">
              <b>الإشعارات</b>
              {unread > 0 && <button type="button" className="nd-link" onClick={() => void readAll()}>اقرأ الكل</button>}
            </div>
            <div className="nd-list">
              {recent === null ? <p className="nd-empty">جارٍ التحميل…</p>
                : recent.length === 0 ? <p className="nd-empty">لا إشعارات بعد. يصلك هنا كل ما يخص مبارياتك وفريقك.</p>
                : recent.map((n) => (
                  <button key={n.id} type="button" className={`nd-item${n.readAt ? '' : ' unread'}`} onClick={() => void go(n)}>
                    <span className="nd-app"><Mark size={22} /></span>
                    <span className="nd-txt"><span className="nd-row"><b>{n.titleAr}</b><small>{relativeTime(n.createdAt)}</small></span><span className="nd-body">{n.bodyAr}</span></span>
                  </button>
                ))}
            </div>
            <a href="/notifications" className="nd-all">عرض كل الإشعارات</a>
          </div>
        )}
      </div>

      <div className="nd-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((t, i) => (
          <DropToast key={t.key} t={t} depth={toasts.length - 1 - i} onOpen={() => { dismiss(t.key); void go(t); }} onClose={() => dismiss(t.key)} />
        ))}
      </div>
    </>
  );
}

/** إشعار منسدل واحد بشكل إشعارات الآيفون؛ يُسحب للأعلى ليُغلق */
function DropToast({ t, depth, onOpen, onClose }: { t: Toast; depth: number; onOpen: () => void; onClose: () => void }) {
  const [dy, setDy] = useState(0);
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  return (
    <div
      className={`nd-toast${t.leaving ? ' out' : ''}`}
      style={{ '--depth': depth, translate: dy ? `0 ${dy}px` : undefined, opacity: dy ? Math.max(0.2, 1 + dy / 120) : undefined } as React.CSSProperties}
      role="status"
      onPointerDown={(e) => { start.current = e.clientY; moved.current = false; }}
      onPointerMove={(e) => { if (start.current === null) return; const d = Math.min(0, e.clientY - start.current); if (d < -4) moved.current = true; setDy(d); }}
      onPointerUp={() => { const d = dy; start.current = null; setDy(0); if (d < -40) onClose(); }}
      onPointerLeave={() => { if (start.current !== null && dy < -40) onClose(); start.current = null; setDy(0); }}
      onPointerCancel={() => { start.current = null; setDy(0); }}
    >
      <button type="button" className="nd-toast-main" onClick={() => { if (!moved.current) onOpen(); }}>
        <span className="nd-app lg"><Mark size={26} /></span>
        <span className="nd-txt">
          <span className="nd-row"><b>{t.titleAr}</b><small>الآن</small></span>
          <span className="nd-body">{t.bodyAr}</span>
        </span>
      </button>
      <button type="button" className="nd-x" aria-label="إغلاق الإشعار" onClick={onClose}>×</button>
      <span className="nd-timer" aria-hidden />
    </div>
  );
}
