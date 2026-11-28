'use client';
import { useEffect, useState } from 'react';
import type { DrawView } from '@/lib/api';
import { DrawScreen } from './screen';
import { Football } from './football';

/** الزر العائم في الرئيسية: كرة قدم وتحتها «قرعة المشجعين» — يفتح شاشة القرعة فوق الصفحة */
export function DrawFab({ draws }: { draws: DrawView[] }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (window.location.hash === '#draw') setOpen(true);
  }, []);
  useEffect(() => {
    document.body.classList.toggle('locked', open);
    return () => document.body.classList.remove('locked');
  }, [open]);
  if (!draws.length) return null;
  const live = draws.some((d) => d.status === 'open');
  const close = () => { setOpen(false); if (window.location.hash === '#draw') history.replaceState(null, '', window.location.pathname); };
  return (
    <>
      <button type="button" className={`dr-fab${live ? ' live' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="قرعة المشجعين — افتح شاشة القرعة">
        <span className="dr-fab-ball"><Football size={60} /></span>
        <span className="dr-fab-label">قرعة المشجعين</span>
      </button>
      {open && (
        <div className="dr-overlay" role="dialog" aria-modal="true" aria-label="قرعة المشجعين">
          <DrawScreen initial={draws} onClose={close} />
        </div>
      )}
    </>
  );
}
