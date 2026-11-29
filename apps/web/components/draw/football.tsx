import { useId } from 'react';
import { PATCHES } from '../splash';

/** كرة القدم نفسها من شاشة البداية (رقع خماسية وخطوط الخياطة ولمعة) — بقصّ مستقل */
export function Football({ size = 56, spin = false, className = '' }: { size?: number; spin?: boolean; className?: string }) {
  const clip = `fb${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg viewBox="-11 -11 22 22" width={size} height={size} className={`football${spin ? ' spin' : ''} ${className}`} aria-hidden="true">
      <defs><clipPath id={clip}><circle cx="0" cy="0" r="10" /></clipPath></defs>
      <g className="fb-rot">
        <circle r="10" fill="#fff" />
        <g clipPath={`url(#${clip})`} fill="#0E1A24">{PATCHES.map((p) => <polygon key={p} points={p} />)}</g>
        <path d="M0 -3.7 V-6 M3.52 -1.14 L5.71 -1.85 M2.17 2.99 L3.53 4.85 M-2.17 2.99 L-3.53 4.85 M-3.52 -1.14 L-5.71 -1.85" fill="none" stroke="#0E1A24" strokeWidth=".8" strokeLinecap="round" />
      </g>
      <circle r="10" fill="none" stroke="#0E1A24" strokeWidth=".9" />
      <ellipse cx="-3.5" cy="-5" rx="3.2" ry="1.8" fill="#fff" opacity=".35" />
    </svg>
  );
}
