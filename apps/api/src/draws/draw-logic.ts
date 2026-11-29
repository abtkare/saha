import { createHash } from 'node:crypto';

/**
 * قرعة المشجعين (الجلسة 20) — منطق خالص قابل للتحقق.
 *
 * السحب: لكل مشترك قيمة sha256(«البذرة:رقم الاشتراك»)، وتُرتَّب تصاعدياً؛ أول مشترك هو صاحب الجائزة الكبرى،
 * والثاني للجائزة الثانية، وهكذا. البذرة عشوائية تُولَّد لحظة السحب (32 بايت) وتُكشف بعده مع بصمة قائمة
 * المشتركين، فيستطيع أي أحد إعادة الحساب والوصول إلى الفائزين أنفسهم.
 */

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** بصمة قائمة المشتركين: sha256 لأرقام الاشتراكات مرتبة تصاعدياً ومفصولة بفاصلة */
export function entriesHash(entryIds: readonly number[]): string {
  return sha256([...entryIds].sort((a, b) => a - b).join(','));
}

/** ترتيب المشتركين حسب البذرة (الأول = الجائزة الكبرى) */
export function drawOrder(seed: string, entryIds: readonly number[]): number[] {
  const keyed = [...new Set(entryIds)].map((id) => ({ id, k: sha256(`${seed}:${id}`) }));
  keyed.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.id - b.id));
  return keyed.map((x) => x.id);
}

/** الفائزون: مركز الجائزة ← رقم الاشتراك. إن قلّ المشتركون عن الجوائز تبقى الجوائز الأخيرة بلا فائز. */
export function pickWinners(seed: string, entryIds: readonly number[], ranks: readonly number[]): Map<number, number> {
  const order = drawOrder(seed, entryIds);
  const sorted = [...ranks].sort((a, b) => a - b);
  const out = new Map<number, number>();
  sorted.forEach((rank, i) => { if (i < order.length) out.set(rank, order[i]); });
  return out;
}

export interface GoalInput { id: number; metric: 'entries' | 'impressions' | 'clicks'; target: number; sponsorId: number | null }
export interface GoalCounts { entries: number; slides: Map<number | null, { impressions: number; clicks: number }> }

/** تقدّم كل هدف ونسبته، وهل تحققت الأهداف كلها (قرعة بلا أهداف = متحققة) */
export function goalProgress(goals: readonly GoalInput[], counts: GoalCounts) {
  const rows = goals.map((g) => {
    const s = counts.slides.get(g.sponsorId) ?? { impressions: 0, clicks: 0 };
    const progress = g.metric === 'entries' ? counts.entries : s[g.metric];
    return { id: g.id, metric: g.metric, sponsorId: g.sponsorId, target: g.target, progress, pct: Math.min(100, Math.floor((progress / g.target) * 100)), met: progress >= g.target };
  });
  return { goals: rows, met: rows.every((r) => r.met) };
}

/** حالة العرض: الجارية التي حلّ موعدها ولم تتحقق أهدافها ← «بانتظار أهداف الرعاة» */
export function drawState(status: string, drawAt: Date, goalsMet: boolean, now = new Date()) {
  if (status === 'open' && drawAt.getTime() <= now.getTime() && !goalsMet) return 'waiting_goals' as const;
  return status as 'draft' | 'open' | 'paused' | 'drawn' | 'cancelled';
}

/** هل يُسحب الآن؟ جارية، حلّ موعدها، وتحققت أهدافها */
export function dueToDraw(status: string, drawAt: Date, goalsMet: boolean, now = new Date()) {
  return status === 'open' && drawAt.getTime() <= now.getTime() && goalsMet;
}
