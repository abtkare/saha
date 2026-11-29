'use client';
import { useCallback, useEffect, useState } from 'react';
import { LoginCard, useSessionState } from '@/components/auth';
import { Empty, SubBar } from '@/components/app-ui';
import { api } from '@/lib/client';
import { relativeTime } from '@/lib/format';

interface Note { id: number; titleAr: string; bodyAr: string; data: Record<string, unknown> | null; readAt: string | null; createdAt: string }

/** رابط داخلي من بيانات الإشعار (path أو مباراة/بطولة/فريق) */
function pathOf(d: Note['data']): string | null {
  if (!d) return null;
  if (typeof d.path === 'string' && d.path.startsWith('/')) return d.path;
  if (typeof d.matchId === 'number') return `/matches/${d.matchId}`;
  if (typeof d.teamId === 'number') return `/teams/${d.teamId}`;
  if (typeof d.tournamentSlug === 'string') return `/tournaments/${d.tournamentSlug}`;
  return null;
}

/** الإشعارات — نفس شاشة الإشعارات في التطبيق */
export default function NotificationsPage() {
  const s = useSessionState();
  const [list, setList] = useState<{ unread: number; items: Note[] } | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<{ unread: number; items: Note[] }>('/me/notifications?limit=50').then(setList).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { if (s.me) void load(); }, [s.me, load]);

  const open = async (n: Note) => {
    if (!n.readAt) await api(`/me/notifications/${n.id}/read`, { method: 'POST' }).catch(() => undefined);
    const p = pathOf(n.data);
    if (p) window.location.href = p; else void load();
  };

  return (
    <>
      <SubBar title="الإشعارات" back="/" />
      {s.loading ? <div className="wrap" style={{ paddingTop: 16 }}><p className="muted">جارٍ التحميل…</p></div>
        : !s.me ? <div className="login-wrap"><LoginCard title="الإشعارات" text="سجّل الدخول برقم هاتفك لترى إشعاراتك." modes={['phone']} onDone={() => void s.reload()} /></div>
        : (
          <div className="wrap stack" style={{ paddingTop: 16 }}>
            {!!list?.unread && (
              <button type="button" className="btn btn-outline small" style={{ alignSelf: 'flex-start' }}
                onClick={async () => { await api('/me/notifications/read-all', { method: 'POST' }).catch(() => undefined); void load(); }}>اقرأ الكل</button>
            )}
            {error && <p className="notice error">{error}</p>}
            {list === null ? <p className="muted">جارٍ التحميل…</p> : list.items.length === 0
              ? <Empty icon="bell">لا إشعارات بعد. يصلك هنا كل ما يخص مبارياتك وفريقك.</Empty>
              : list.items.map((n) => (
                <button key={n.id} type="button" className={`card note-card${n.readAt ? '' : ' unread'}`} onClick={() => void open(n)}>
                  <span className="note-top">{!n.readAt && <i aria-label="غير مقروء" />}<b>{n.titleAr}</b><small>{relativeTime(n.createdAt)}</small></span>
                  <span className="muted small">{n.bodyAr}</span>
                </button>
              ))}
          </div>
        )}
    </>
  );
}
