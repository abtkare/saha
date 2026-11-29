'use client';
import { Icon } from './icons';

/** زر الرجوع في شريط الشاشة الفرعية: يرجع للصفحة السابقة في الموقع، وإلا يفتح الصفحة الأم */
export function BackButton({ fallback }: { fallback: string }) {
  return (
    <a
      href={fallback} className="back-btn" aria-label="رجوع"
      onClick={(e) => {
        try {
          if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) {
            e.preventDefault();
            history.back();
          }
        } catch { /* نكمل للرابط */ }
      }}
    >
      <Icon name="back" size={26} />
    </a>
  );
}
