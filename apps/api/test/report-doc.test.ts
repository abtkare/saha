/**
 * مركز التقارير (الجلسة 22): المنطق الخالص لشكل التقرير، وتوزيع التقارير على الأدوار.
 */
import { describe, expect, it } from 'vitest';
import { REPORT_DEFS, REPORT_KINDS, ROLES, reportsFor, reportsForPermissions, permissionsOf, type ReportKind, type Role } from '@saha/shared';
import { avg1, dailySeries, docToCsv, hoursBetween, pct, reportFilename, reportReference, type ReportDoc } from '../src/reports/report-doc';

/** الجدول المتوقع مكتوباً مستقلاً عن REPORT_DEFS: كل دور ← تقاريره (بدخول TOTP لأدوار الإدارة) */
const EXPECTED: Record<Role, ReportKind[]> = {
  super_admin: [...REPORT_KINDS],
  content_editor: ['content'],
  sponsor_manager: ['sponsors', 'finance', 'draws'],
  tournament_manager: ['tournament', 'matches', 'discipline', 'team'],
  referee: ['matches'],
  team_manager: ['team'],
  discipline_committee: ['discipline'],
  sponsor_viewer: ['sponsors', 'draws'],
};

describe('توزيع التقارير على الأدوار', () => {
  it('كل دور يرى تقاريره فقط', () => {
    for (const role of ROLES) expect(reportsFor([{ role }], true).sort(), role).toEqual([...EXPECTED[role]].sort());
  });
  it('أدوار الإدارة بلا TOTP لا ترى شيئاً', () => {
    for (const role of ['super_admin', 'content_editor', 'sponsor_manager'] as Role[]) expect(reportsFor([{ role }], false)).toEqual([]);
    expect(reportsFor([{ role: 'referee' }], false)).toEqual(['matches']);
  });
  it('الدور المقيّد بنطاق يرى نوع التقرير نفسه (والنطاق يُفرض في الخادم)', () => {
    expect(reportsFor([{ role: 'tournament_manager', tournamentId: 4 }])).toEqual(EXPECTED.tournament_manager);
    expect(reportsFor([{ role: 'sponsor_viewer', sponsorId: 2 }])).toEqual(EXPECTED.sponsor_viewer);
  });
  it('الأدوار المتعددة تجمع التقارير، والواجهة تحسبها من الصلاحيات بالنتيجة نفسها', () => {
    const grants = [{ role: 'referee' as Role }, { role: 'team_manager' as Role, teamId: 3 }];
    expect(reportsFor(grants).sort()).toEqual(['matches', 'team']);
    for (const role of ROLES) expect(reportsForPermissions(permissionsOf([{ role }], true)).sort()).toEqual(reportsFor([{ role }], true).sort());
  });
  it('لكل تقرير عنوان ووصف وجمهور ومجموعة', () => {
    for (const k of REPORT_KINDS) {
      const d = REPORT_DEFS[k];
      expect(d.kind).toBe(k);
      expect(d.title.length).toBeGreaterThan(3);
      expect(d.permissions.length).toBeGreaterThan(0);
    }
  });
});

describe('أدوات التقرير', () => {
  it('النسب والمتوسطات', () => {
    expect(pct(1, 3)).toBe(33.33);
    expect(pct(5, 0)).toBe(0);
    expect(avg1(10, 4)).toBe(2.5);
    expect(avg1(1, 0)).toBe(0);
    expect(hoursBetween(new Date('2026-11-01T10:00:00Z'), new Date('2026-11-01T13:30:00Z'))).toBe(3.5);
  });
  it('السلسلة اليومية متصلة والأيام الخارجة عنها تُهمل', () => {
    const s = dailySeries('2026-11-28', '2026-12-01', [{ day: '2026-11-29', n: 3 }, { day: '2026-11-29', n: 2 }, { day: '2026-12-05', n: 9 }]);
    expect(s).toEqual([{ x: '2026-11-28', y: 0 }, { x: '2026-11-29', y: 5 }, { x: '2026-11-30', y: 0 }, { x: '2026-12-01', y: 0 }]);
  });
  it('الرقم المرجعي ثابت لنفس المدخلات ويتغير بغيرها', () => {
    const at = new Date('2026-11-29T04:00:00Z');
    const a = reportReference('executive', 'all', '2026-11-01', '2026-11-29', at);
    expect(a).toMatch(/^SAHA-EXE-20261129-[0-9A-F]{4}$/);
    expect(reportReference('executive', 'all', '2026-11-01', '2026-11-29', at)).toBe(a);
    expect(reportReference('executive', '5', '2026-11-01', '2026-11-29', at)).not.toBe(a);
  });
});

describe('تصدير CSV', () => {
  const doc: ReportDoc = {
    kind: 'sponsors', title: 'تقرير أداء الرعاة', subtitle: '', scopeLabel: 'زين، العراق', from: '2026-11-01', to: '2026-11-02', usesPeriod: true,
    previous: null, generatedAt: '2026-11-29 07:00', preparedFor: { name: 'مدير', roles: ['مدير عام'] }, reference: 'SAHA-SPO-20261129-0000',
    kpis: [{ label: 'مرات الظهور', value: 10, delta: -5 }, { label: 'نسبة النقر', value: '20%' }],
    insights: ['نص'],
    sections: [
      { type: 'table', id: 't', title: 'الشرائح', columns: [{ key: 'a', label: 'الشريحة' }, { key: 'b', label: 'الظهور', num: true, unit: 'مرة' }], rows: [{ a: '=HYPERLINK("x")', b: 7 }, { a: 'سطر "مقتبس"', b: -3 }], total: { a: 'المجموع', b: 4 } },
      { type: 'series', id: 's', title: 'يومي', label: 'الظهور', points: [{ x: '2026-11-01', y: 1 }] },
      { type: 'bars', id: 'b', title: 'أشرطة', rows: [{ label: 'أ', value: 2, note: 'ملاحظة' }] },
    ],
  };
  const csv = docToCsv(doc);
  const lines = csv.slice(1).split('\r\n');
  it('يبدأ بعلامة BOM ليقرأ Excel العربية', () => expect(csv.charCodeAt(0)).toBe(0xfeff));
  it('فيه الترويسة والمؤشرات وكل الأقسام', () => {
    expect(lines[0]).toBe('تقرير أداء الرعاة');
    expect(lines).toContain('النطاق,زين، العراق');
    expect(lines).toContain('الفترة,2026-11-01 → 2026-11-02');
    expect(lines).toContain('مرات الظهور,10,-5');
    expect(lines).toContain('الشريحة,الظهور (مرة)');
    expect(lines).toContain('المجموع,4');
    expect(lines).toContain('2026-11-01,1');
    expect(lines).toContain('أ,2,ملاحظة');
  });
  it('يمنع حقن الصيغ ويهرّب الاقتباس، ويُبقي الأرقام السالبة أرقاماً', () => {
    expect(lines).toContain(`"'=HYPERLINK(""x"")",7`);
    expect(lines).toContain('"سطر ""مقتبس""",-3');
  });
  it('اسم الملف لاتيني بالنطاق والفترة', () => {
    expect(reportFilename(doc, 3)).toBe('saha-report-sponsors-3-2026-11-01-2026-11-02.csv');
    expect(reportFilename({ ...doc, kind: 'team', usesPeriod: false }, 9)).toBe('saha-report-team-9.csv');
  });
});
