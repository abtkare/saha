import { describe, expect, it } from 'vitest';
import { kickoffCountdown, matchDayWord, matchRoundLabel, matchWinner } from '@saha/shared';

/** بطاقات المباريات الجديدة (الجلسة 23): الفائز والعدّ التنازلي */
describe('matchWinner', () => {
  it('الفائز من النتيجة ثم ركلات الترجيح', () => {
    expect(matchWinner({ homeScore: null, awayScore: null })).toBeNull();
    expect(matchWinner({ homeScore: 3, awayScore: 1 })).toBe('home');
    expect(matchWinner({ homeScore: 0, awayScore: 2 })).toBe('away');
    expect(matchWinner({ homeScore: 2, awayScore: 2 })).toBe('draw');
    expect(matchWinner({ homeScore: 1, awayScore: 1, homePens: 4, awayPens: 5 })).toBe('away');
    expect(matchWinner({ homeScore: 1, awayScore: 1, homePens: null, awayPens: null })).toBe('draw');
  });
});

describe('kickoffCountdown', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  const at = (min: number) => new Date(now + min * 60_000).toISOString();
  it('النصوص العربية بالمفرد والمثنى والجمع', () => {
    expect(kickoffCountdown(null, now)).toBeNull();
    expect(kickoffCountdown(at(-3), now)).toEqual({ label: 'حان موعدها', soon: true, started: true });
    expect(kickoffCountdown(at(1), now)?.label).toBe('بعد دقيقة');
    expect(kickoffCountdown(at(2), now)?.label).toBe('بعد دقيقتين');
    expect(kickoffCountdown(at(7), now)?.label).toBe('بعد 7 دقائق');
    expect(kickoffCountdown(at(45), now)).toEqual({ label: 'بعد 45 دقيقة', soon: true, started: false });
    expect(kickoffCountdown(at(60), now)?.label).toBe('بعد ساعة');
    expect(kickoffCountdown(at(125), now)?.label).toBe('بعد 2 س 5 د');
    expect(kickoffCountdown(at(180), now)).toEqual({ label: 'بعد 3 ساعات', soon: false, started: false });
    expect(kickoffCountdown(at(26 * 60), now)?.label).toBe('بعد يوم');
    expect(kickoffCountdown(at(48 * 60), now)?.label).toBe('بعد يومين');
    expect(kickoffCountdown(at(5 * 24 * 60), now)?.label).toBe('بعد 5 أيام');
    expect(kickoffCountdown(at(14 * 24 * 60), now)?.label).toBe('بعد 14 يوماً');
  });
});

describe('matchDayWord و matchRoundLabel', () => {
  it('اليوم وغداً وأمس بتوقيت بغداد', () => {
    const now = Date.parse('2026-11-30T22:30:00Z'); // 01:30 فجر 1 كانون الأول ببغداد
    expect(matchDayWord('2026-12-01T15:00:00Z', now)).toBe('اليوم');
    expect(matchDayWord('2026-11-30T20:00:00Z', now)).toBe('أمس');
    expect(matchDayWord('2026-12-01T21:30:00Z', now)).toBe('غداً');
    expect(matchDayWord('2026-12-05T15:00:00Z', now)).toBeNull();
    expect(matchDayWord(null, now)).toBeNull();
  });
  it('الدور أو الجولة', () => {
    expect(matchRoundLabel({ stage: 'qf', round: 1 })).toBe('ربع النهائي');
    expect(matchRoundLabel({ stage: 'league', round: 3 })).toBe('الجولة 3');
    expect(matchRoundLabel({ stage: 'group', round: 2 })).toBe('المجموعات · الجولة 2');
    expect(matchRoundLabel({ round: null })).toBeNull();
  });
});
