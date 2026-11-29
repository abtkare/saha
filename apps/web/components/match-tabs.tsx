'use client';
import { useState } from 'react';
import type { MatchItem } from '@/lib/api';
import { MatchCard } from './cards';
import { Empty, Section } from './app-ui';

const LABELS = ['أمس', 'اليوم', 'غداً'];
const TITLES = ['مباريات الأمس', 'مباريات اليوم', 'مباريات الغد'];
const EMPTY = ['لم تُلعب مباريات أمس.', 'لا مباريات اليوم.', 'لا مباريات غداً.'];

/** قسم المباريات — نفس الرئيسية في التطبيق: العنوان يتبع اليوم، وتبويبات أمس/اليوم/غداً بعرض كامل */
export function MatchTabs({ days, failed }: { days: MatchItem[][]; failed: boolean }) {
  const [day, setDay] = useState(1);
  return (
    <Section title={TITLES[day]} action="البطولات" href="/tournaments" id="matches">
      <div className="tabs" role="tablist" aria-label="اختر اليوم">
        {LABELS.map((l, i) => (
          <button key={l} type="button" role="tab" aria-selected={day === i} onClick={() => setDay(i)}>{l}</button>
        ))}
      </div>
      {failed ? <Empty icon="clock">تعذّر تحميل المباريات الآن. حاول بعد قليل.</Empty>
        : days[day].length === 0 ? <Empty icon="clock">{EMPTY[day]}</Empty>
        : days[day].map((m) => <MatchCard key={m.id} m={m} showTournament />)}
    </Section>
  );
}
