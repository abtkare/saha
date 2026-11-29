'use client';
import { useEffect, useState } from 'react';

/**
 * تبويبات الصفحة (المباريات/الترتيب/الفرق/الهدافون) كما في التطبيق.
 * كل الألواح تُرسم من الخادم (للبحث والروابط)، والظاهر واحد فقط. الرابط #table مثلاً يفتح تبويبه.
 */
export function PanelTabs({ tabs, label }: { tabs: { key: string; label: string; body: React.ReactNode }[]; label: string }) {
  const [cur, setCur] = useState(tabs[0]?.key);
  useEffect(() => {
    const pick = () => {
      const h = decodeURIComponent(window.location.hash.replace('#', ''));
      const hit = tabs.find((t) => t.key === h || (h === 'stars' && t.key === 'scorers'));
      if (hit) setCur(hit.key);
    };
    pick();
    window.addEventListener('hashchange', pick);
    return () => window.removeEventListener('hashchange', pick);
  }, [tabs]);
  return (
    <>
      <div className="wrap" style={{ paddingTop: 16 }}>
        <div className="tabs scroll" role="tablist" aria-label={label}>
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" id={`tab-${t.key}`} aria-controls={`panel-${t.key}`} aria-selected={cur === t.key}
              onClick={() => { setCur(t.key); history.replaceState(null, '', `#${t.key}`); }}>{t.label}</button>
          ))}
        </div>
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`panel-${t.key}`} aria-labelledby={`tab-${t.key}`} hidden={cur !== t.key}>{t.body}</div>
      ))}
    </>
  );
}
