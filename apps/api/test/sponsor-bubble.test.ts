import { describe, expect, it } from 'vitest';
import {
  BUBBLE_EMPTY, BUBBLE_RULES, baghdadDay, bubbleAudience, bubbleDecide, bubbleReacted, bubbleShown, bubbleTouch, parseBubbleState, type BubbleState,
} from '@saha/shared';

/** قواعد فقاعة الراعي الدائم (الجلسة 24) */
const T0 = Date.parse('2026-11-30T07:00:00Z'); // 10:00 بغداد
const min = (m: number) => m * 60_000;

/** يحاكي فتح شاشة: تجديد اليوم والجلسة ثم القرار، ويسجّل الظهور إن ظهرت */
function open(s: BubbleState, now: number, audience = 'fan' as Parameters<typeof bubbleDecide>[2], screen = 'home', ids = [7]) {
  const t = bubbleTouch(s, now);
  const d = bubbleDecide(t, now, audience, screen, ids);
  return { s: d.show ? bubbleShown(t, now, d.bannerId) : t, d };
}

describe('الفئة', () => {
  it('الأكثر انشغالاً يغلب', () => {
    expect(bubbleAudience(null)).toBe('fan');
    expect(bubbleAudience([], true)).toBe('player');
    expect(bubbleAudience(['team_manager'], true)).toBe('team_manager');
    expect(bubbleAudience(['team_manager', 'referee'])).toBe('official');
    expect(bubbleAudience(['referee', 'super_admin'])).toBe('staff');
    expect(bubbleAudience(['sponsor_viewer'])).toBe('staff');
  });
});

describe('الحدود', () => {
  it('المشجع: مرة في الجلسة، 45 دقيقة فاصل، 3 في اليوم', () => {
    let s = { ...BUBBLE_EMPTY };
    let r = open(s, T0); expect(r.d.show).toBe(true); s = r.s;
    r = open(s, T0 + min(5)); expect(r.d).toEqual({ show: false, reason: 'session_cap' }); s = r.s;
    // غاب 30 دقيقة = جلسة جديدة، لكن الفاصل 45 لم يمر
    r = open(s, T0 + min(36)); expect(r.d).toEqual({ show: false, reason: 'gap' }); s = r.s;
    r = open(s, T0 + min(90)); expect(r.d.show).toBe(true); s = r.s;
    r = open(s, T0 + min(180)); expect(r.d.show).toBe(true); s = r.s;
    r = open(s, T0 + min(300)); expect(r.d).toEqual({ show: false, reason: 'day_cap' }); s = r.s;
    // يوم جديد في بغداد (منتصف الليل = 21:00 UTC)
    r = open(s, Date.parse('2026-11-30T21:05:00Z')); expect(r.d.show).toBe(true);
  });

  it('النشاط المستمر لا يبدأ جلسة جديدة', () => {
    let s = open({ ...BUBBLE_EMPTY }, T0).s;
    for (let m = 10; m <= 120; m += 10) { const r = open(s, T0 + min(m)); expect(r.d.show).toBe(false); s = r.s; }
  });

  it('مدير الفريق مرتان يومياً بفاصل 90 دقيقة، والحكم والإدارة مرة', () => {
    expect(BUBBLE_RULES.team_manager).toEqual({ perDay: 2, gapMin: 90 });
    let s = open({ ...BUBBLE_EMPTY }, T0, 'team_manager').s;
    expect(open(s, T0 + min(60), 'team_manager').d).toEqual({ show: false, reason: 'gap' });
    s = open(s, T0 + min(95), 'team_manager').s; expect(s.count).toBe(2);
    expect(open(s, T0 + min(300), 'team_manager').d).toEqual({ show: false, reason: 'day_cap' });
    for (const a of ['official', 'staff'] as const) {
      const one = open({ ...BUBBLE_EMPTY }, T0, a).s;
      expect(open(one, T0 + min(240), a).d).toEqual({ show: false, reason: 'day_cap' });
    }
  });

  it('لا تظهر خارج الرئيسية والبطولة والمباراة، ولا بلا راعٍ', () => {
    expect(bubbleDecide(bubbleTouch(BUBBLE_EMPTY, T0), T0, 'fan', 'admin', [1])).toEqual({ show: false, reason: 'screen' });
    expect(bubbleDecide(bubbleTouch(BUBBLE_EMPTY, T0), T0, 'fan', 'home', [])).toEqual({ show: false, reason: 'none' });
    expect(bubbleDecide(bubbleTouch(BUBBLE_EMPTY, T0), T0, 'fan', 'match', [1]).show).toBe(true);
  });
});

describe('التناوب والإرهاق', () => {
  it('الأقل ظهوراً اليوم أولاً ثم بالترتيب، والحد اليومي مجموع للرعاة', () => {
    const ids = [3, 9];
    let s = { ...BUBBLE_EMPTY }; const got: number[] = [];
    for (const m of [0, 60, 120, 180]) { const r = open(s, T0 + min(m), 'fan', 'home', ids); if (r.d.show) got.push(r.d.bannerId); s = r.s; }
    expect(got).toEqual([3, 9, 3]);
  });

  it('3 إغلاقات متتالية = فقاعة واحدة يومياً لأسبوع، والنقرة تصفّر العدّ', () => {
    let s = { ...BUBBLE_EMPTY };
    s = bubbleReacted(s, T0, 'dismiss'); s = bubbleReacted(s, T0, 'dismiss'); s = bubbleReacted(s, T0, 'click');
    expect(s.dismissStreak).toBe(0); expect(s.quietUntil).toBe(0);
    for (let i = 0; i < 3; i++) s = bubbleReacted(s, T0, 'dismiss');
    expect(s.quietUntil).toBe(T0 + 7 * 86_400_000);
    s = open(s, T0 + min(1)).s;
    expect(open(s, T0 + min(120)).d).toEqual({ show: false, reason: 'day_cap' });
    // بعد الأسبوع يعود الحد العادي
    const later = T0 + 8 * 86_400_000;
    s = open(s, later).s; expect(open(s, later + min(60)).d.show).toBe(true);
  });

  it('قراءة حالة تالفة لا تكسر شيئاً', () => {
    expect(parseBubbleState('{bad')).toEqual(BUBBLE_EMPTY);
    expect(parseBubbleState(null)).toEqual(BUBBLE_EMPTY);
    expect(parseBubbleState(JSON.stringify({ count: 'x', seen: { 3: 2 } })).seen).toEqual({ 3: 2 });
    expect(baghdadDay(Date.parse('2026-11-30T20:59:00Z'))).toBe('2026-11-30');
    expect(baghdadDay(Date.parse('2026-11-30T21:00:00Z'))).toBe('2026-12-01');
  });
});
