/**
 * الجلسة 20 — منطق خالص لقرعة المشجعين: السحب القابل للتحقق، الأهداف، الحالة، الشبكات.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { drawPrizeLabel, drawTier, maskPhone, phoneOperator } from '@saha/shared';
import { drawOrder, drawState, dueToDraw, entriesHash, goalProgress, pickWinners } from '../src/draws/draw-logic';

const h = (s: string) => createHash('sha256').update(s).digest('hex');

describe('السحب', () => {
  const ids = Array.from({ length: 50 }, (_, i) => 100 + i * 3);
  const seed = 'a'.repeat(64);

  it('الترتيب يطابق حساباً مستقلاً بـ sha256(البذرة:الرقم) تصاعدياً', () => {
    const independent = [...ids].sort((a, b) => (h(`${seed}:${a}`) < h(`${seed}:${b}`) ? -1 : 1));
    expect(drawOrder(seed, ids)).toEqual(independent);
  });

  it('النتيجة لا تتأثر بترتيب قائمة المشتركين، وتتغير بتغير البذرة', () => {
    const shuffled = [...ids].reverse();
    expect(drawOrder(seed, shuffled)).toEqual(drawOrder(seed, ids));
    expect(drawOrder('b'.repeat(64), ids)).not.toEqual(drawOrder(seed, ids));
  });

  it('الجائزة الكبرى لأول مشترك في الترتيب، وبلا تكرار للفائز', () => {
    const w = pickWinners(seed, ids, [3, 1, 2, 4, 5, 6, 7, 8, 9, 10]);
    const order = drawOrder(seed, ids);
    expect(w.get(1)).toBe(order[0]);
    expect(w.get(10)).toBe(order[9]);
    expect(new Set(w.values()).size).toBe(10);
  });

  it('مشتركون أقل من الجوائز: الجوائز الأخيرة بلا فائز', () => {
    const w = pickWinners(seed, [7, 8, 9], [1, 2, 3, 4, 5]);
    expect([...w.keys()]).toEqual([1, 2, 3]);
  });

  it('بصمة المشتركين مستقلة عن الترتيب', () => {
    expect(entriesHash([3, 1, 2])).toBe(h('1,2,3'));
    expect(entriesHash([1, 2, 3])).toBe(entriesHash([2, 3, 1]));
  });

  it('توزيع عادل تقريباً: كل مشترك يفوز بالكبرى بنسبة متقاربة عبر بذور كثيرة', () => {
    const small = [1, 2, 3, 4, 5];
    const wins = new Map<number, number>();
    for (let i = 0; i < 5000; i++) { const top = drawOrder(h(`s${i}`), small)[0]; wins.set(top, (wins.get(top) ?? 0) + 1); }
    for (const id of small) expect(wins.get(id)!).toBeGreaterThan(850); // المتوقع 1000
  });
});

describe('أهداف الرعاة', () => {
  const slides = new Map<number | null, { impressions: number; clicks: number }>([[5, { impressions: 900, clicks: 40 }], [null, { impressions: 1200, clicks: 60 }]]);

  it('التقدّم والنسبة لكل هدف، والتحقق يحتاج كل الأهداف', () => {
    const p = goalProgress([
      { id: 1, metric: 'entries', target: 100, sponsorId: null },
      { id: 2, metric: 'impressions', target: 800, sponsorId: 5 },
      { id: 3, metric: 'clicks', target: 50, sponsorId: 5 },
    ], { entries: 120, slides });
    expect(p.goals.map((g) => [g.progress, g.pct, g.met])).toEqual([[120, 100, true], [900, 100, true], [40, 80, false]]);
    expect(p.met).toBe(false);
  });

  it('راعٍ بلا شرائح = صفر، وقرعة بلا أهداف متحققة', () => {
    expect(goalProgress([{ id: 1, metric: 'clicks', target: 1, sponsorId: 9 }], { entries: 0, slides }).met).toBe(false);
    expect(goalProgress([], { entries: 0, slides }).met).toBe(true);
  });
});

describe('حالة القرعة', () => {
  const past = new Date(Date.now() - 1000);
  const future = new Date(Date.now() + 60_000);
  it('جارية حلّ موعدها بلا أهداف متحققة ← بانتظار الأهداف، ولا تُسحب', () => {
    expect(drawState('open', past, false)).toBe('waiting_goals');
    expect(dueToDraw('open', past, false)).toBe(false);
  });
  it('تُسحب فقط إن كانت جارية وحلّ موعدها وتحققت أهدافها', () => {
    expect(dueToDraw('open', past, true)).toBe(true);
    expect(dueToDraw('open', future, true)).toBe(false);
    expect(dueToDraw('paused', past, true)).toBe(false);
    expect(drawState('open', future, false)).toBe('open');
  });
});

describe('الشبكات والعرض', () => {
  it('شبكة الرقم من مقدّمته بكل الصيغ', () => {
    expect(phoneOperator('07701234567')).toBe('asiacell');
    expect(phoneOperator('+9647801234567')).toBe('zain');
    expect(phoneOperator('9647901234567')).toBe('zain');
    expect(phoneOperator('٠٧٥٠١٢٣٤٥٦٧')).toBe('korek');
    expect(phoneOperator('07601234567')).toBeNull();
    expect(phoneOperator(null)).toBeNull();
  });
  it('الرقم المخفي والأسماء والفئات', () => {
    expect(maskPhone('+9647701234567')).toBe('0770•••4567');
    expect(drawPrizeLabel(1)).toBe('الجائزة الكبرى');
    expect(drawPrizeLabel(10)).toBe('الجائزة العاشرة');
    expect([1, 2, 3, 4].map(drawTier)).toEqual(['grand', 'silver', 'bronze', 'regular']);
  });
});
