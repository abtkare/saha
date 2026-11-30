import { Controller, Get, Injectable, Param, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import {
  DISPUTE_DECISION_LABELS, MFA_ROLES, PHONE_OPERATOR_LABELS, PRIZE_STATUS_LABELS, REPORT_DEFS, REPORT_KINDS, RESULT_STATUS_LABELS,
  ROLE_LABELS, ROLE_PERMISSIONS, SLIDE_TYPE_LABELS, TOURNAMENT_KIND_LABELS, TOURNAMENT_STATUS_LABELS, CONTENT_STATUS_LABELS,
  SPONSOR_REQUEST_STATUS_LABELS, ctr, drawPrizeLabel, hasPermission, maskPhone, reportsFor,
  type ContentStatus, type DisputeDecision, type Permission, type PhoneOperator, type PrizeStatus, type ReportKind, type ResultStatus,
  type Role, type SlideType, type SponsorRequestStatus, type TournamentKind, type TournamentStatus,
} from '@saha/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/arabic-error.filter';
import { AuthGuard, assertActive } from '../auth/auth.guard';
import type { AuthContext, AuthedRequest } from '../auth/auth.types';
import { baghdadToday } from '../matches/matches.service';
import { addDays, dayParam, daysBetween } from '../content/common';
import { REPORT_MAX_DAYS } from '../content/report';
import { delta, previousRange } from '../content/analytics';
import { computeStandings, COUNTED_STATUSES, isGroupStage } from '../tournaments/standings';
import {
  avg1, dailySeries, docToCsv, hoursBetween, pct, reportFilename, reportReference,
  type Cell, type KpiItem, type ReportDoc, type Section,
} from './report-doc';

export interface ReportQuery { from?: string; to?: string; tournamentId?: string; teamId?: string; sponsorId?: string }

type Ids = number[] | null; // null = الكل
const uniq = (a: number[]) => [...new Set(a)];
const merge = (a: Ids, b: Ids): Ids => (a === null || b === null ? null : uniq([...a, ...b]));
const within = (ids: Ids, id: number) => ids === null || ids.includes(id);
const n = (v: bigint | number | null | undefined) => Number(v ?? 0);
const iqd = new Intl.NumberFormat('en-US');
const money = (v: number) => `${iqd.format(v)} د.ع`;
const at = (d: Date | null | undefined) => (d ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).replace(',', '') : null);
const dayOf = (d: Date | null | undefined) => (d ? baghdadToday(d) : null);
const startOf = (day: string) => new Date(`${day}T00:00:00+03:00`);
const optId = (v: string | undefined, label: string) => {
  if (v === undefined || v === '') return undefined;
  if (!/^\d{1,9}$/.test(v)) throw new AppError(400, 'VALIDATION_ERROR', `قيمة «${label}» غير صحيحة.`);
  return Number(v);
};
const forbidden = () => new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية لهذا التقرير.');
const playerName = (p: { firstName: string; lastName: string | null } | null | undefined) => (p ? `${p.firstName} ${p.lastName ?? ''}`.trim() : '—');

/** أسماء عربية لعمليات سجل التدقيق الأكثر شيوعاً (الباقي يظهر باسمه التقني) */
const ACTION_LABELS: Record<string, string> = {
  'auth.admin_login': 'دخول الإدارة', 'auth.admin_login_failed': 'محاولة دخول إدارة فاشلة', 'auth.refresh_reuse': 'إعادة استخدام رمز جلسة (مشبوه)',
  'auth.totp_enable': 'تفعيل التحقق الثنائي', 'auth.password_change': 'تغيير كلمة السر', 'user.register': 'تسجيل مستخدم', 'user.update': 'تعديل حساب',
  'user.delete': 'حذف حساب', 'role.grant': 'منح دور', 'role.revoke': 'سحب دور', 'tournament.create': 'إنشاء بطولة', 'tournament.update': 'تعديل بطولة',
  'tournament.status': 'تغيير حالة بطولة', 'tournament.draw': 'قرعة بطولة', 'tournament.redraw': 'إعادة قرعة', 'tournament.schedule': 'جدولة المباريات',
  'tournament.fees_enable': 'تفعيل الرسوم', 'tournament.fees_disable': 'إلغاء الرسوم', 'registration.create': 'تسجيل فريق في بطولة', 'registration.fee': 'تسجيل رسوم',
  'match.result': 'إدخال نتيجة', 'match.confirm': 'تأكيد نتيجة', 'match.auto_final': 'نتيجة نهائية تلقائياً', 'match.update': 'تعديل مباراة',
  'dispute.create': 'تقديم اعتراض', 'dispute.vote': 'تصويت لجنة', 'slide.create': 'إنشاء شريحة', 'slide.update': 'تعديل شريحة', 'slide.approve': 'اعتماد شريحة',
  'post.create': 'إنشاء خبر/صفحة', 'post.update': 'تعديل خبر/صفحة', 'sponsor.create': 'إضافة راعٍ', 'sponsor.update': 'تعديل راعٍ',
  'sponsor_request.create': 'طلب رعاية', 'sponsor_request.accept': 'قبول طلب رعاية', 'sponsor_request.reject': 'رفض طلب رعاية',
  'prize.create': 'إضافة جائزة', 'prize.deliver': 'تسليم جائزة', 'prize.confirm': 'تأكيد استلام جائزة', 'draw.run': 'سحب قرعة المشجعين',
  'draw.enter': 'اشتراك في القرعة', 'report.view': 'عرض تقرير', 'report.export': 'تصدير تقرير', 'draw.create': 'إنشاء قرعة', 'team.create': 'إنشاء فريق', 'team.player_add': 'إضافة لاعب', 'media.upload': 'رفع ملف',
};

/**
 * مركز التقارير (الجلسة 22): تقارير احترافية بشكل موحّد (ReportDoc) لكل دور حسب صلاحياته ونطاقه.
 * - GET /reports ← التقارير المتاحة للمستخدم وخيارات النطاق لكل منها
 * - GET /reports/:kind?from&to&tournamentId&teamId&sponsorId ← التقرير
 * - GET /reports/:kind/csv ← التقرير نفسه بملف CSV يفتح في Excel
 * كل طلب تقرير يُكتب في سجل التدقيق (report.view / report.export).
 */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  // ───────────── النطاق ─────────────

  /** المعرّفات المسموحة لصلاحية بمفتاح نطاق: null = الكل (دور بلا نطاق)، [] = لا شيء */
  private ids(auth: AuthContext, perm: Permission, key: 'tournamentId' | 'teamId' | 'sponsorId'): Ids {
    if (hasPermission(auth.grants, perm, {}, auth.mfa)) return null;
    return uniq(auth.grants
      .filter((g) => (!MFA_ROLES.includes(g.role) || auth.mfa) && ROLE_PERMISSIONS[g.role]?.includes(perm) && g[key] != null)
      .map((g) => g[key]!));
  }
  private has(auth: AuthContext, perm: Permission) {
    return auth.grants.some((g) => (!MFA_ROLES.includes(g.role) || auth.mfa) && ROLE_PERMISSIONS[g.role]?.includes(perm));
  }

  private tournamentScope(auth: AuthContext, kind: 'tournament' | 'matches' | 'discipline'): Ids {
    const perms: Permission[] = kind === 'discipline' ? ['disputes.decide', 'tournaments.manage'] : ['tournaments.manage'];
    let out: Ids = [];
    for (const p of perms) if (this.has(auth, p)) out = merge(out, this.ids(auth, p, 'tournamentId'));
    return out;
  }

  private async teamScope(auth: AuthContext): Promise<Ids> {
    if (hasPermission(auth.grants, 'tournaments.manage', {}, auth.mfa) || hasPermission(auth.grants, 'team.page.edit', {}, auth.mfa)) return null;
    const own = this.ids(auth, 'team.page.edit', 'teamId') ?? [];
    const tIds = this.has(auth, 'tournaments.manage') ? this.ids(auth, 'tournaments.manage', 'tournamentId') ?? [] : [];
    const viaTournaments = tIds.length
      ? (await this.prisma.tournamentRegistration.findMany({ where: { tournamentId: { in: tIds } }, select: { teamId: true } })).map((r) => r.teamId)
      : [];
    const managed = this.has(auth, 'team.page.edit')
      ? (await this.prisma.team.findMany({ where: { managerId: auth.userId }, select: { id: true } })).map((t) => t.id)
      : [];
    return uniq([...own, ...viaTournaments, ...managed]);
  }

  private sponsorScope(auth: AuthContext, kind: 'sponsors' | 'draws'): Ids {
    let out: Ids = this.has(auth, 'sponsor.reports.view') ? this.ids(auth, 'sponsor.reports.view', 'sponsorId') : [];
    if (kind === 'draws' && this.has(auth, 'sponsors.manage')) out = merge(out, this.ids(auth, 'sponsors.manage', 'sponsorId'));
    return out;
  }

  /** حكم بلا صلاحية إدارة بطولة: يرى مبارياته فقط */
  private refereeOnly(auth: AuthContext) {
    return !this.has(auth, 'tournaments.manage');
  }

  // ───────────── الكتالوج ─────────────

  async catalog(auth: AuthContext) {
    assertActive(auth);
    const kinds = reportsFor(auth.grants, auth.mfa);
    const tournamentsOf = async (ids: Ids) => this.prisma.tournament.findMany({
      where: ids === null ? {} : { id: { in: ids } }, orderBy: { id: 'desc' }, take: 200, select: { id: true, nameAr: true, status: true },
    }).then((l) => l.sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]).map((t) => ({ id: t.id, label: `${t.nameAr} · ${TOURNAMENT_STATUS_LABELS[t.status as TournamentStatus]}` })));
    const out = [];
    for (const kind of kinds) {
      const def = REPORT_DEFS[kind];
      let options: { id: number; label: string }[] | null = null;
      let required = false;
      if (kind === 'tournament' || kind === 'discipline' || (kind === 'matches' && !this.refereeOnly(auth))) {
        options = await tournamentsOf(this.tournamentScope(auth, kind));
        required = kind === 'tournament';
      } else if (kind === 'matches') {
        const mine = await this.prisma.match.findMany({ where: { refereeId: auth.userId }, distinct: ['tournamentId'], select: { tournamentId: true } });
        options = await tournamentsOf(mine.map((m) => m.tournamentId));
      } else if (kind === 'team') {
        const ids = await this.teamScope(auth);
        options = (await this.prisma.team.findMany({ where: ids === null ? {} : { id: { in: ids } }, orderBy: { nameAr: 'asc' }, take: 500, select: { id: true, nameAr: true, city: true } }))
          .map((t) => ({ id: t.id, label: t.city ? `${t.nameAr} · ${t.city}` : t.nameAr }));
        required = true;
      } else if (kind === 'sponsors' || kind === 'draws') {
        const ids = this.sponsorScope(auth, kind);
        options = (await this.prisma.sponsor.findMany({ where: ids === null ? {} : { id: { in: ids } }, orderBy: { nameAr: 'asc' }, select: { id: true, nameAr: true } }))
          .map((s) => ({ id: s.id, label: s.nameAr }));
        required = ids !== null;
      }
      out.push({ ...def, options, required, scopeLabel: def.scope === 'none' ? 'كل المنصة' : null });
    }
    return { reports: out, today: baghdadToday() };
  }

  // ───────────── بناء التقرير ─────────────

  async build(auth: AuthContext, kindParam: string, q: ReportQuery, action: 'report.view' | 'report.export' = 'report.view'): Promise<ReportDoc & { scopeId: number | null }> {
    assertActive(auth);
    if (!(REPORT_KINDS as readonly string[]).includes(kindParam)) throw new AppError(404, 'REPORT_NOT_FOUND', 'هذا التقرير غير موجود.');
    const kind = kindParam as ReportKind;
    if (!reportsFor(auth.grants, auth.mfa).includes(kind)) throw forbidden();
    const def = REPORT_DEFS[kind];

    const to = dayParam(q.to, 'إلى تاريخ') ?? baghdadToday();
    const from = dayParam(q.from, 'من تاريخ') ?? addDays(to, -29);
    if (from > to) throw new AppError(400, 'INVALID_RANGE', 'تاريخ البداية بعد تاريخ النهاية.');
    if (daysBetween(from, to) + 1 > REPORT_MAX_DAYS) throw new AppError(400, 'RANGE_TOO_LONG', `الفترة أطول من ${REPORT_MAX_DAYS} يوماً.`);
    const p: Period = { from, to, a: startOf(from), b: startOf(addDays(to, 1)), prev: previousRange(from, to) };

    const me = await this.prisma.user.findUnique({ where: { id: auth.userId }, select: { fullName: true } });
    const roles = [...new Set(auth.grants.filter((g) => !MFA_ROLES.includes(g.role) || auth.mfa).map((g) => ROLE_LABELS[g.role as Role]))];

    let body: Body;
    let scopeId: number | null = null;
    switch (kind) {
      case 'executive': body = await this.executive(p); break;
      case 'tournament': { const id = await this.pickTournament(auth, kind, q, true); scopeId = id; body = await this.tournament(id!); break; }
      case 'matches': { const id = await this.pickTournament(auth, kind, q, false); scopeId = id; body = await this.matches(auth, p, id); break; }
      case 'discipline': { const id = await this.pickTournament(auth, kind, q, false); scopeId = id; body = await this.discipline(auth, p, id); break; }
      case 'team': { const id = await this.pickTeam(auth, q); scopeId = id; body = await this.team(id); break; }
      case 'sponsors': { const s = this.pickSponsor(auth, kind, q); scopeId = s.id; body = await this.sponsors(p, s.id, s.allowed); break; }
      case 'draws': { const s = this.pickSponsor(auth, kind, q); scopeId = s.id; body = await this.draws(p, s.id, s.allowed, this.has(auth, 'sponsors.manage') && s.allowed === null); break; }
      case 'finance': body = await this.finance(p); break;
      case 'content': body = await this.content(p); break;
      case 'users': body = await this.users(p); break;
      case 'audit': body = await this.auditReport(p); break;
      default: throw new AppError(404, 'REPORT_NOT_FOUND', 'هذا التقرير غير موجود.');
    }

    const now = new Date();
    await this.audit.record({ actorUserId: auth.userId, action, entity: 'report', entityId: kind, payload: { from, to, scopeId } });
    return {
      kind, title: def.title, subtitle: def.description, scopeLabel: body.scopeLabel,
      from, to, usesPeriod: def.usesPeriod, previous: def.usesPeriod && body.compare ? p.prev : null,
      generatedAt: at(now)!, preparedFor: { name: me?.fullName ?? '—', roles },
      reference: reportReference(kind, String(scopeId ?? 'all'), from, to, now),
      kpis: body.kpis, insights: body.insights, sections: body.sections, scopeId,
    };
  }

  private async pickTournament(auth: AuthContext, kind: 'tournament' | 'matches' | 'discipline', q: ReportQuery, required: boolean) {
    const id = optId(q.tournamentId, 'البطولة');
    if (kind === 'matches' && this.refereeOnly(auth)) return id ?? null; // الحكم: مبارياته فقط، والبطولة فلتر
    const allowed = this.tournamentScope(auth, kind);
    if (id !== undefined) {
      if (!within(allowed, id)) throw forbidden();
      if (!(await this.prisma.tournament.findUnique({ where: { id }, select: { id: true } }))) throw new AppError(404, 'TOURNAMENT_NOT_FOUND', 'البطولة غير موجودة.');
      return id;
    }
    if (allowed !== null && allowed.length === 1) return allowed[0];
    if (!required) {
      if (allowed !== null && !allowed.length) throw forbidden();
      return null; // كل البطولات المسموحة
    }
    const first = (await this.prisma.tournament.findMany({ where: allowed === null ? {} : { id: { in: allowed } }, orderBy: { id: 'desc' }, take: 200, select: { id: true, status: true } }))
      .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status])[0];
    if (!first) throw new AppError(404, 'TOURNAMENT_NOT_FOUND', 'لا توجد بطولة لعرض تقريرها.');
    return first.id;
  }

  private async pickTeam(auth: AuthContext, q: ReportQuery) {
    const allowed = await this.teamScope(auth);
    const id = optId(q.teamId, 'الفريق');
    if (id !== undefined) {
      if (!within(allowed, id)) throw forbidden();
      return id;
    }
    const first = await this.prisma.team.findFirst({ where: allowed === null ? {} : { id: { in: allowed } }, orderBy: { id: 'asc' }, select: { id: true } });
    if (!first) throw new AppError(404, 'TEAM_NOT_FOUND', 'لا يوجد فريق لعرض تقريره.');
    return first.id;
  }

  private pickSponsor(auth: AuthContext, kind: 'sponsors' | 'draws', q: ReportQuery) {
    const allowed = this.sponsorScope(auth, kind);
    if (allowed !== null && !allowed.length) throw forbidden();
    const id = optId(q.sponsorId, 'الراعي');
    if (id !== undefined && !within(allowed, id)) throw new AppError(403, 'FORBIDDEN', 'لا تملك صلاحية لهذا الراعي.');
    return { id: id ?? (allowed && allowed.length === 1 ? allowed[0] : null), allowed };
  }

  // ───────────── التقرير التنفيذي ─────────────

  private async executive(p: Period): Promise<Body> {
    const [usersNow, usersPrev, usersTotal, tournaments, matchesNow, matchesPrev, goalsNow, imp, impPrev, fees, prizes, openDisputes, review, signupDays, impDays] = await Promise.all([
      this.prisma.user.count({ where: { createdAt: { gte: p.a, lt: p.b }, status: { not: 'deleted' } } }),
      this.prisma.user.count({ where: { createdAt: { gte: startOf(p.prev.from), lt: p.a }, status: { not: 'deleted' } } }),
      this.prisma.user.count({ where: { status: { not: 'deleted' } } }),
      this.prisma.tournament.findMany({
        where: { status: { not: 'cancelled' } }, orderBy: [{ status: 'asc' }, { id: 'desc' }], take: 30,
        select: { id: true, nameAr: true, kind: true, status: true, _count: { select: { registrations: { where: { status: 'approved' } } } }, matches: { select: { resultStatus: true } } },
      }),
      this.prisma.match.count({ where: { kickoffAt: { gte: p.a, lt: p.b }, resultStatus: { not: 'scheduled' } } }),
      this.prisma.match.count({ where: { kickoffAt: { gte: startOf(p.prev.from), lt: p.a }, resultStatus: { not: 'scheduled' } } }),
      this.prisma.matchEvent.count({ where: { type: 'goal', match: { kickoffAt: { gte: p.a, lt: p.b }, resultStatus: { in: [...COUNTED_STATUSES] } } } }),
      this.slideTotals(p.from, p.to, null, null),
      this.slideTotals(p.prev.from, p.prev.to, null, null),
      this.prisma.tournamentRegistration.aggregate({ _sum: { feePaidIqd: true }, where: { feePaidIqd: { gt: 0 } } }),
      this.prisma.prize.aggregate({ _sum: { amountIqd: true }, _count: { _all: true } }),
      this.prisma.dispute.count({ where: { status: 'open' } }),
      Promise.all([this.prisma.post.count({ where: { status: 'review' } }), this.prisma.heroSlide.count({ where: { status: 'review' } })]),
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char((created_at AT TIME ZONE 'Asia/Baghdad')::date, 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM users WHERE created_at >= ${p.a} AND created_at < ${p.b} AND status <> 'deleted' GROUP BY 1`,
      this.slideDays(p.from, p.to, null, null),
    ]);
    const provisional = await this.prisma.match.count({ where: { resultStatus: 'provisional' } });
    const topSponsors = await this.sponsorRanking(p.from, p.to, null, 5);
    const running = tournaments.filter((t) => t.status === 'running').length;

    const insights: string[] = [];
    const dUsers = delta(usersNow, usersPrev);
    insights.push(dUsers === null ? `انضم ${usersNow} مستخدماً جديداً في الفترة.` : `التسجيلات ${dUsers >= 0 ? 'ارتفعت' : 'انخفضت'} ${Math.abs(dUsers)}% عن الفترة السابقة (${usersNow} مقابل ${usersPrev}).`);
    if (imp.impressions) insights.push(`شرائح الرعاة ظهرت ${iqd.format(imp.impressions)} مرة بنسبة نقر ${ctr(imp.impressions, imp.clicks)}%${topSponsors[0] ? `، والأعلى ظهوراً «${topSponsors[0].nameAr}»` : ''}.`);
    if (provisional) insights.push(`${provisional} نتيجة مؤقتة تنتظر تأكيد مديري الفرق.`);
    if (openDisputes) insights.push(`${openDisputes} اعتراض مفتوح ينتظر قرار لجنة الانضباط.`);
    if (review[0] + review[1]) insights.push(`${review[0] + review[1]} عنصر محتوى قيد المراجعة (${review[0]} خبر/صفحة و${review[1]} شريحة).`);

    return {
      scopeLabel: 'كل المنصة', compare: true,
      kpis: [
        { label: 'مستخدمون جدد', value: usersNow, delta: dUsers, sub: `الإجمالي ${iqd.format(usersTotal)}`, icon: 'users' },
        { label: 'بطولات جارية', value: running, sub: `من ${tournaments.length} بطولة`, icon: 'trophy', tone: 'gold' },
        { label: 'مباريات لُعبت', value: matchesNow, delta: delta(matchesNow, matchesPrev), sub: `${goalsNow} هدفاً`, icon: 'whistle' },
        { label: 'ظهور شرائح الرعاة', value: iqd.format(imp.impressions), delta: delta(imp.impressions, impPrev.impressions), sub: `${iqd.format(imp.clicks)} نقرة · ${ctr(imp.impressions, imp.clicks)}%`, icon: 'eye', tone: 'info' },
        { label: 'رسوم محصّلة (تراكمي)', value: money(n(fees._sum.feePaidIqd)), icon: 'coins', tone: 'gold' },
        { label: 'جوائز معلنة (تراكمي)', value: money(n(prizes._sum.amountIqd)), sub: `${prizes._count._all} جائزة`, icon: 'gift' },
        { label: 'اعتراضات مفتوحة', value: openDisputes, tone: openDisputes ? 'danger' : undefined, icon: 'flag' },
        { label: 'قيد المراجعة', value: review[0] + review[1], sub: 'أخبار وشرائح', icon: 'news' },
      ],
      insights,
      sections: [
        { type: 'series', id: 'signups', title: 'التسجيلات يوماً بيوم', label: 'مستخدمون جدد', points: dailySeries(p.from, p.to, signupDays) },
        { type: 'series', id: 'impressions', title: 'ظهور شرائح الرعاة يوماً بيوم', label: 'مرات الظهور', color: '#1F5FC4', points: impDays.map((d) => ({ x: d.x, y: d.impressions })) },
        {
          type: 'table', id: 'tournaments', title: 'البطولات', note: 'التقدّم = المباريات التي لها نتيجة من مجموع مبارياتها.',
          columns: [{ key: 'name', label: 'البطولة' }, { key: 'kind', label: 'النوع' }, { key: 'status', label: 'الحالة' }, { key: 'teams', label: 'الفرق', num: true }, { key: 'played', label: 'لُعبت', num: true }, { key: 'total', label: 'المباريات', num: true }, { key: 'progress', label: 'التقدّم', num: true, unit: '%' }],
          rows: tournaments.map((t) => {
            const played = t.matches.filter((m) => m.resultStatus !== 'scheduled').length;
            return { name: t.nameAr, kind: TOURNAMENT_KIND_LABELS[t.kind as TournamentKind], status: TOURNAMENT_STATUS_LABELS[t.status as TournamentStatus], teams: t._count.registrations, played, total: t.matches.length, progress: pct(played, t.matches.length) };
          }),
        },
        {
          type: 'table', id: 'top-sponsors', title: 'أعلى الرعاة ظهوراً في الفترة',
          columns: [{ key: 'name', label: 'الراعي' }, { key: 'impressions', label: 'الظهور', num: true }, { key: 'clicks', label: 'النقرات', num: true }, { key: 'ctr', label: 'نسبة النقر', num: true, unit: '%' }],
          rows: topSponsors.map((s) => ({ name: s.nameAr, impressions: s.impressions, clicks: s.clicks, ctr: s.ctr })), empty: 'لا ظهور لشرائح الرعاة في الفترة.',
        },
      ],
    };
  }

  // ───────────── تقرير البطولة ─────────────

  private async tournament(id: number): Promise<Body> {
    const t = await this.prisma.tournament.findUnique({
      where: { id },
      select: {
        id: true, nameAr: true, kind: true, status: true, format: true, city: true, startsOn: true, endsOn: true, feesEnabled: true, entryFeeIqd: true, maxTeams: true,
        registrations: { select: { status: true, groupLabel: true, feePaidIqd: true, team: { select: { id: true, nameAr: true, verifiedAt: true } } } },
        matches: { select: { id: true, stage: true, round: true, homeTeamId: true, awayTeamId: true, homeScore: true, awayScore: true, resultStatus: true, kickoffAt: true, resultEnteredAt: true, refereeId: true } },
        prizes: { select: { category: true, rank: true, titleAr: true, amountIqd: true, status: true, team: { select: { nameAr: true } }, player: { select: { firstName: true, lastName: true } } }, orderBy: [{ category: 'asc' }, { rank: 'asc' }] },
      },
    });
    if (!t) throw new AppError(404, 'TOURNAMENT_NOT_FOUND', 'البطولة غير موجودة.');
    const approved = t.registrations.filter((r) => r.status === 'approved');
    const teams = approved.map((r) => r.team);
    const standings = computeStandings(teams, t.matches.filter((m) => isGroupStage(m.stage)));
    const byStatus = new Map<string, number>();
    for (const m of t.matches) byStatus.set(m.resultStatus, (byStatus.get(m.resultStatus) ?? 0) + 1);
    const counted = t.matches.filter((m) => (COUNTED_STATUSES as readonly string[]).includes(m.resultStatus) && m.homeScore !== null && m.awayScore !== null);
    const goals = counted.reduce((s, m) => s + m.homeScore! + m.awayScore!, 0);
    const played = t.matches.filter((m) => m.resultStatus !== 'scheduled').length;

    const [scorers, cards, disputes] = await Promise.all([
      this.prisma.matchEvent.groupBy({ by: ['playerId', 'teamId'], where: { type: 'goal', playerId: { not: null }, match: { tournamentId: id, resultStatus: { in: [...COUNTED_STATUSES] } } }, _count: { _all: true }, orderBy: { _count: { playerId: 'desc' } }, take: 10 }),
      this.prisma.matchEvent.groupBy({ by: ['type'], where: { type: { in: ['yellow_card', 'red_card'] }, match: { tournamentId: id } }, _count: { _all: true } }),
      this.prisma.dispute.groupBy({ by: ['status'], where: { match: { tournamentId: id } }, _count: { _all: true } }),
    ]);
    const players = await this.prisma.player.findMany({ where: { id: { in: scorers.map((s) => s.playerId!) } }, select: { id: true, firstName: true, lastName: true } });
    const teamName = new Map(t.registrations.map((r) => [r.team.id, r.team.nameAr]));
    const yellow = cards.find((c) => c.type === 'yellow_card')?._count._all ?? 0;
    const red = cards.find((c) => c.type === 'red_card')?._count._all ?? 0;
    const dCount = (s: string) => disputes.find((d) => d.status === s)?._count._all ?? 0;
    const collected = approved.reduce((s, r) => s + (r.feePaidIqd ?? 0), 0);
    const expected = t.feesEnabled ? t.entryFeeIqd * approved.length : 0;
    const prizeTotal = t.prizes.reduce((s, x) => s + x.amountIqd, 0);
    const now = Date.now();
    const overdue = t.matches.filter((m) => m.resultStatus === 'scheduled' && m.kickoffAt && m.kickoffAt.getTime() < now - 3 * 3600_000).length;

    const insights: string[] = [];
    insights.push(t.matches.length
      ? `لُعبت ${played} من ${t.matches.length} مباراة (${pct(played, t.matches.length)}%) بمعدل ${avg1(goals, counted.length)} هدف للمباراة.`
      : `لم تُجدول مباريات بعد — ${approved.length} فريق معتمد من ${t.registrations.length} طلب تسجيل.`);
    if (standings[0]?.played) insights.push(`المتصدر «${standings[0].team.nameAr}» بـ ${standings[0].points} نقطة.`);
    if (scorers[0]) insights.push(`الهداف «${playerName(players.find((x) => x.id === scorers[0].playerId))}» بـ ${scorers[0]._count._all} أهداف.`);
    if (overdue) insights.push(`${overdue} مباراة مضى موعدها بلا نتيجة مدخلة.`);
    if (t.feesEnabled && expected > collected) insights.push(`رسوم غير محصّلة: ${money(expected - collected)}.`);

    const STAGE_ORDER: ResultStatus[] = ['scheduled', 'provisional', 'confirmed', 'disputed', 'final'];
    return {
      scopeLabel: `${t.nameAr} · ${TOURNAMENT_KIND_LABELS[t.kind as TournamentKind]}${t.city ? ` · ${t.city}` : ''}`, compare: false,
      kpis: [
        { label: 'الفرق المعتمدة', value: approved.length, sub: t.maxTeams ? `من ${t.maxTeams} مقعداً` : `${t.registrations.length} طلب تسجيل`, icon: 'users' },
        { label: 'المباريات', value: `${played}/${t.matches.length}`, sub: `${pct(played, t.matches.length)}% مكتملة`, icon: 'whistle' },
        { label: 'الأهداف', value: goals, sub: `${avg1(goals, counted.length)} للمباراة`, icon: 'ball', tone: 'gold' },
        { label: 'البطاقات', value: yellow + red, sub: `${yellow} صفراء · ${red} حمراء`, icon: 'flag', tone: red ? 'danger' : undefined },
        { label: 'الاعتراضات', value: dCount('open') + dCount('upheld') + dCount('rejected'), sub: `${dCount('open')} مفتوح`, icon: 'flag' },
        { label: 'الرسوم المحصّلة', value: money(collected), sub: t.feesEnabled ? `المتوقع ${money(expected)}` : 'الاشتراك مجاني', icon: 'coins' },
        { label: 'الجوائز', value: money(prizeTotal), sub: `${t.prizes.length} جائزة`, icon: 'gift', tone: 'gold' },
        { label: 'حالة البطولة', value: TOURNAMENT_STATUS_LABELS[t.status as TournamentStatus], sub: t.startsOn ? `من ${dayOf(t.startsOn)}` : undefined, icon: 'trophy' },
      ],
      insights,
      sections: [
        { type: 'bars', id: 'results', title: 'المباريات حسب حالة النتيجة', rows: STAGE_ORDER.map((s) => ({ label: RESULT_STATUS_LABELS[s], value: byStatus.get(s) ?? 0 })) },
        {
          type: 'table', id: 'standings', title: 'جدول الترتيب', note: 'من النتائج المعتمدة والنهائية فقط (الدوري ودور المجموعات).',
          columns: [{ key: 'pos', label: '#', num: true }, { key: 'team', label: 'الفريق' }, { key: 'p', label: 'لعب', num: true }, { key: 'w', label: 'فاز', num: true }, { key: 'd', label: 'تعادل', num: true }, { key: 'l', label: 'خسر', num: true }, { key: 'gf', label: 'له', num: true }, { key: 'ga', label: 'عليه', num: true }, { key: 'gd', label: 'الفارق', num: true }, { key: 'pts', label: 'النقاط', num: true }],
          rows: standings.map((r) => ({ pos: r.position, team: r.team.nameAr, p: r.played, w: r.won, d: r.drawn, l: r.lost, gf: r.goalsFor, ga: r.goalsAgainst, gd: r.goalDiff, pts: r.points })),
          empty: 'لا فرق معتمدة بعد.',
        },
        {
          type: 'table', id: 'scorers', title: 'الهدافون',
          columns: [{ key: 'pos', label: '#', num: true }, { key: 'player', label: 'اللاعب' }, { key: 'team', label: 'الفريق' }, { key: 'goals', label: 'الأهداف', num: true }],
          rows: scorers.map((s, i) => ({ pos: i + 1, player: playerName(players.find((x) => x.id === s.playerId)), team: teamName.get(s.teamId) ?? '—', goals: s._count._all })),
          empty: 'لا أهداف مسجّلة بعد.',
        },
        {
          type: 'table', id: 'registrations', title: 'التسجيل والرسوم',
          columns: [{ key: 'team', label: 'الفريق' }, { key: 'status', label: 'الحالة' }, { key: 'group', label: 'المجموعة' }, { key: 'verified', label: 'موثّق' }, { key: 'fee', label: 'المدفوع', num: true, unit: 'د.ع' }],
          rows: t.registrations.map((r) => ({ team: r.team.nameAr, status: REG_LABELS[r.status] ?? r.status, group: r.groupLabel ?? '—', verified: r.team.verifiedAt ? 'نعم' : 'لا', fee: r.feePaidIqd ?? 0 })),
          total: { team: 'المجموع', fee: collected },
        },
        {
          type: 'table', id: 'prizes', title: 'الجوائز',
          columns: [{ key: 'title', label: 'الجائزة' }, { key: 'winner', label: 'الفائز' }, { key: 'amount', label: 'القيمة', num: true, unit: 'د.ع' }, { key: 'status', label: 'الحالة' }],
          rows: t.prizes.map((x) => ({ title: x.titleAr ?? (x.category === 'team_place' ? `المركز ${x.rank}` : `أفضل لاعب ${x.rank}`), winner: x.team?.nameAr ?? (x.player ? playerName(x.player) : '—'), amount: x.amountIqd, status: PRIZE_STATUS_LABELS[x.status as PrizeStatus] })),
          total: { title: 'المجموع', amount: prizeTotal }, empty: 'لم تُحدَّد جوائز.',
        },
      ],
    };
  }

  // ───────────── المباريات والحكام ─────────────

  private async matches(auth: AuthContext, p: Period, tournamentId: number | null): Promise<Body> {
    const refOnly = this.refereeOnly(auth);
    const allowed = refOnly ? null : this.tournamentScope(auth, 'matches');
    const where = {
      kickoffAt: { gte: p.a, lt: p.b },
      ...(refOnly ? { refereeId: auth.userId } : {}),
      ...(tournamentId !== null ? { tournamentId } : allowed !== null ? { tournamentId: { in: allowed } } : {}),
    };
    const list = await this.prisma.match.findMany({
      where, orderBy: { kickoffAt: 'asc' }, take: 2000,
      select: {
        id: true, kickoffAt: true, resultStatus: true, homeScore: true, awayScore: true, resultEnteredAt: true, finalizedAt: true, venue: true, refereeId: true,
        tournament: { select: { nameAr: true } }, homeTeam: { select: { nameAr: true } }, awayTeam: { select: { nameAr: true } },
        referee: { select: { id: true, fullName: true } }, _count: { select: { disputes: true } },
        disputes: { select: { status: true } }, events: { select: { type: true } },
      },
    });
    const prevCount = await this.prisma.match.count({ where: { ...where, kickoffAt: { gte: startOf(p.prev.from), lt: p.a } } });
    const now = Date.now();
    const played = list.filter((m) => m.resultStatus !== 'scheduled');
    const overdue = list.filter((m) => m.resultStatus === 'scheduled' && m.kickoffAt && m.kickoffAt.getTime() < now - 3 * 3600_000);
    const goals = played.reduce((s, m) => s + (m.homeScore ?? 0) + (m.awayScore ?? 0), 0);
    const cnt = (s: string) => list.filter((m) => m.resultStatus === s).length;
    const entryDelays = played.filter((m) => m.resultEnteredAt && m.kickoffAt).map((m) => hoursBetween(m.kickoffAt!, m.resultEnteredAt!));
    const avgDelay = avg1(entryDelays.reduce((s, v) => s + v, 0), entryDelays.length);
    const cards = list.reduce((s, m) => s + m.events.filter((e) => e.type === 'yellow_card' || e.type === 'red_card').length, 0);

    const refs = new Map<number, { name: string; assigned: number; entered: number; delay: number[]; disputes: number; upheld: number }>();
    for (const m of list) {
      if (!m.referee) continue;
      const r = refs.get(m.referee.id) ?? { name: m.referee.fullName, assigned: 0, entered: 0, delay: [] as number[], disputes: 0, upheld: 0 };
      r.assigned++;
      if (m.resultStatus !== 'scheduled') r.entered++;
      if (m.resultEnteredAt && m.kickoffAt) r.delay.push(hoursBetween(m.kickoffAt, m.resultEnteredAt));
      r.disputes += m.disputes.length;
      r.upheld += m.disputes.filter((d) => d.status === 'upheld').length;
      refs.set(m.referee.id, r);
    }
    const days = dailySeries(p.from, p.to, list.map((m) => ({ day: dayOf(m.kickoffAt)!, n: 1 })));
    const scope = refOnly ? 'مبارياتي حَكَماً' : tournamentId !== null ? (list[0]?.tournament.nameAr ?? (await this.tName(tournamentId))) : allowed === null ? 'كل البطولات' : 'بطولاتي';

    const insights: string[] = [];
    insights.push(`${list.length} مباراة في الفترة، لها نتيجة ${played.length} (${pct(played.length, list.length)}%) بمعدل ${avg1(goals, played.length)} هدف للمباراة.`);
    if (entryDelays.length) insights.push(`متوسط زمن إدخال النتيجة بعد صافرة البداية: ${avgDelay} ساعة.`);
    if (overdue.length) insights.push(`${overdue.length} مباراة مضى موعدها بأكثر من 3 ساعات بلا نتيجة — تحتاج متابعة الحكم.`);
    if (cnt('provisional')) insights.push(`${cnt('provisional')} نتيجة مؤقتة تنتظر تأكيد مديري الفريقين.`);

    return {
      scopeLabel: scope, compare: true,
      kpis: [
        { label: 'مباريات الفترة', value: list.length, delta: delta(list.length, prevCount), icon: 'whistle' },
        { label: 'لها نتيجة', value: played.length, sub: `${pct(played.length, list.length)}%`, icon: 'check' },
        { label: 'نهائية', value: cnt('final'), sub: `${cnt('confirmed')} معتمدة`, icon: 'shield', tone: 'info' },
        { label: 'تنتظر التأكيد', value: cnt('provisional'), icon: 'clock', tone: cnt('provisional') ? 'gold' : undefined },
        { label: 'متنازع عليها', value: cnt('disputed'), icon: 'flag', tone: cnt('disputed') ? 'danger' : undefined },
        { label: 'متأخرة بلا نتيجة', value: overdue.length, icon: 'clock', tone: overdue.length ? 'danger' : undefined },
        { label: 'الأهداف', value: goals, sub: `${avg1(goals, played.length)} للمباراة`, icon: 'ball', tone: 'gold' },
        { label: 'البطاقات', value: cards, sub: `زمن الإدخال ${avgDelay} س`, icon: 'flag' },
      ],
      insights,
      sections: [
        { type: 'series', id: 'per-day', title: 'المباريات يوماً بيوم', label: 'مباريات', points: days },
        {
          type: 'table', id: 'referees', title: 'أداء الحكام', note: 'زمن الإدخال = من موعد المباراة حتى إدخال النتيجة.',
          columns: [{ key: 'name', label: 'الحكم' }, { key: 'assigned', label: 'مباريات', num: true }, { key: 'entered', label: 'أدخل نتيجتها', num: true }, { key: 'rate', label: 'الإنجاز', num: true, unit: '%' }, { key: 'delay', label: 'متوسط زمن الإدخال', num: true, unit: 'ساعة' }, { key: 'disputes', label: 'اعتراضات', num: true }, { key: 'upheld', label: 'قُبلت', num: true }],
          rows: [...refs.values()].sort((a, b) => b.assigned - a.assigned).map((r) => ({ name: r.name, assigned: r.assigned, entered: r.entered, rate: pct(r.entered, r.assigned), delay: avg1(r.delay.reduce((s, v) => s + v, 0), r.delay.length), disputes: r.disputes, upheld: r.upheld })),
          empty: 'لا حكام معيّنون لمباريات الفترة.',
        },
        {
          type: 'table', id: 'overdue', title: 'مباريات متأخرة بلا نتيجة',
          columns: [{ key: 'when', label: 'الموعد' }, { key: 'tournament', label: 'البطولة' }, { key: 'match', label: 'المباراة' }, { key: 'referee', label: 'الحكم' }],
          rows: overdue.map((m) => ({ when: at(m.kickoffAt), tournament: m.tournament.nameAr, match: `${m.homeTeam.nameAr} × ${m.awayTeam.nameAr}`, referee: m.referee?.fullName ?? 'غير معيّن' })),
          empty: 'لا مباريات متأخرة. 👍',
        },
        {
          type: 'table', id: 'list', title: 'كل مباريات الفترة',
          columns: [{ key: 'when', label: 'الموعد' }, { key: 'tournament', label: 'البطولة' }, { key: 'home', label: 'المضيف' }, { key: 'score', label: 'النتيجة' }, { key: 'away', label: 'الضيف' }, { key: 'status', label: 'الحالة' }, { key: 'referee', label: 'الحكم' }],
          rows: list.map((m) => ({ when: at(m.kickoffAt), tournament: m.tournament.nameAr, home: m.homeTeam.nameAr, score: m.homeScore === null ? '—' : `${m.homeScore} - ${m.awayScore}`, away: m.awayTeam.nameAr, status: RESULT_STATUS_LABELS[m.resultStatus as ResultStatus], referee: m.referee?.fullName ?? '—' })),
          empty: 'لا مباريات في الفترة.',
        },
      ],
    };
  }

  // ───────────── الانضباط والاعتراضات ─────────────

  private async discipline(auth: AuthContext, p: Period, tournamentId: number | null): Promise<Body> {
    const allowed = this.tournamentScope(auth, 'discipline');
    const tWhere = tournamentId !== null ? { tournamentId } : allowed !== null ? { tournamentId: { in: allowed } } : {};
    const [list, prevCount, cardEvents] = await Promise.all([
      this.prisma.dispute.findMany({
        where: { createdAt: { gte: p.a, lt: p.b }, match: tWhere }, orderBy: { createdAt: 'desc' }, take: 1000,
        select: {
          id: true, status: true, decision: true, createdAt: true, decidedAt: true, team: { select: { nameAr: true } }, _count: { select: { votes: true } },
          match: { select: { homeTeam: { select: { nameAr: true } }, awayTeam: { select: { nameAr: true } }, tournament: { select: { nameAr: true } } } },
        },
      }),
      this.prisma.dispute.count({ where: { createdAt: { gte: startOf(p.prev.from), lt: p.a }, match: tWhere } }),
      this.prisma.matchEvent.findMany({
        where: { type: { in: ['yellow_card', 'red_card'] }, match: { ...tWhere, kickoffAt: { gte: p.a, lt: p.b } } },
        select: { type: true, teamId: true, team: { select: { nameAr: true } }, player: { select: { id: true, firstName: true, lastName: true } } },
      }),
    ]);
    const decided = list.filter((d) => d.decidedAt);
    const hours = decided.map((d) => hoursBetween(d.createdAt, d.decidedAt!));
    const avgH = avg1(hours.reduce((s, v) => s + v, 0), hours.length);
    const st = (s: string) => list.filter((d) => d.status === s).length;
    const byTeam = new Map<string, { y: number; r: number }>();
    const byPlayer = new Map<number, { name: string; team: string; y: number; r: number }>();
    for (const e of cardEvents) {
      const t = byTeam.get(e.team.nameAr) ?? { y: 0, r: 0 };
      if (e.type === 'yellow_card') t.y++; else t.r++;
      byTeam.set(e.team.nameAr, t);
      if (e.player) {
        const pl = byPlayer.get(e.player.id) ?? { name: playerName(e.player), team: e.team.nameAr, y: 0, r: 0 };
        if (e.type === 'yellow_card') pl.y++; else pl.r++;
        byPlayer.set(e.player.id, pl);
      }
    }
    const yellow = cardEvents.filter((e) => e.type === 'yellow_card').length;
    const red = cardEvents.length - yellow;
    const decisions = new Map<string, number>();
    for (const d of list) if (d.decision) decisions.set(d.decision, (decisions.get(d.decision) ?? 0) + 1);

    const insights: string[] = [];
    insights.push(`${list.length} اعتراض في الفترة: ${st('open')} مفتوح، ${st('upheld')} مقبول، ${st('rejected')} مرفوض.`);
    if (hours.length) insights.push(`متوسط مدة البت: ${avgH} ساعة${hours.some((h) => h > 48) ? `، و${hours.filter((h) => h > 48).length} قرار تجاوز 48 ساعة` : ''}.`);
    const worst = [...byTeam.entries()].sort((a, b) => (b[1].y + b[1].r * 3) - (a[1].y + a[1].r * 3))[0];
    if (worst) insights.push(`أكثر الفرق إنذارات: «${worst[0]}» (${worst[1].y} صفراء، ${worst[1].r} حمراء).`);

    return {
      scopeLabel: tournamentId !== null ? await this.tName(tournamentId) : allowed === null ? 'كل البطولات' : 'بطولاتي', compare: true,
      kpis: [
        { label: 'اعتراضات الفترة', value: list.length, delta: delta(list.length, prevCount), icon: 'flag' },
        { label: 'مفتوحة', value: st('open'), tone: st('open') ? 'danger' : undefined, icon: 'clock' },
        { label: 'مقبولة', value: st('upheld'), sub: `${pct(st('upheld'), decided.length)}% من القرارات`, icon: 'check' },
        { label: 'مرفوضة', value: st('rejected'), icon: 'close' },
        { label: 'متوسط مدة البت', value: avgH, unit: ' ساعة', icon: 'clock', tone: 'info' },
        { label: 'بطاقات صفراء', value: yellow, icon: 'flag', tone: 'gold' },
        { label: 'بطاقات حمراء', value: red, icon: 'flag', tone: red ? 'danger' : undefined },
      ],
      insights,
      sections: [
        { type: 'bars', id: 'decisions', title: 'قرارات اللجنة', rows: (Object.keys(DISPUTE_DECISION_LABELS) as DisputeDecision[]).map((k) => ({ label: DISPUTE_DECISION_LABELS[k], value: decisions.get(k) ?? 0 })) },
        {
          type: 'table', id: 'disputes', title: 'سجل الاعتراضات',
          columns: [{ key: 'when', label: 'التاريخ' }, { key: 'tournament', label: 'البطولة' }, { key: 'match', label: 'المباراة' }, { key: 'by', label: 'المعترض' }, { key: 'status', label: 'الحالة' }, { key: 'decision', label: 'القرار' }, { key: 'votes', label: 'الأصوات', num: true }, { key: 'hours', label: 'مدة البت', num: true, unit: 'ساعة' }],
          rows: list.map((d) => ({ when: at(d.createdAt), tournament: d.match.tournament.nameAr, match: `${d.match.homeTeam.nameAr} × ${d.match.awayTeam.nameAr}`, by: d.team?.nameAr ?? '—', status: DISPUTE_STATUS[d.status] ?? d.status, decision: d.decision ? DISPUTE_DECISION_LABELS[d.decision as DisputeDecision] ?? d.decision : '—', votes: d._count.votes, hours: d.decidedAt ? hoursBetween(d.createdAt, d.decidedAt) : null })),
          empty: 'لا اعتراضات في الفترة.',
        },
        {
          type: 'table', id: 'team-cards', title: 'البطاقات حسب الفريق', note: 'نقاط اللعب النظيف: الصفراء نقطة والحمراء 3 (الأقل أفضل).',
          columns: [{ key: 'team', label: 'الفريق' }, { key: 'y', label: 'صفراء', num: true }, { key: 'r', label: 'حمراء', num: true }, { key: 'pts', label: 'النقاط', num: true }],
          rows: [...byTeam.entries()].map(([team, v]) => ({ team, y: v.y, r: v.r, pts: v.y + v.r * 3 })).sort((a, b) => b.pts - a.pts),
          empty: 'لا بطاقات في الفترة.',
        },
        {
          type: 'table', id: 'player-cards', title: 'اللاعبون الأكثر إنذاراً',
          columns: [{ key: 'player', label: 'اللاعب' }, { key: 'team', label: 'الفريق' }, { key: 'y', label: 'صفراء', num: true }, { key: 'r', label: 'حمراء', num: true }],
          rows: [...byPlayer.values()].sort((a, b) => (b.y + b.r * 3) - (a.y + a.r * 3)).slice(0, 20).map((v) => ({ player: v.name, team: v.team, y: v.y, r: v.r })),
          empty: 'لا بطاقات مسجّلة باسم لاعب.',
        },
      ],
    };
  }

  // ───────────── تقرير الفريق ─────────────

  private async team(id: number): Promise<Body> {
    const t = await this.prisma.team.findUnique({
      where: { id },
      select: {
        id: true, nameAr: true, city: true, ownerName: true, verifiedAt: true, createdAt: true, manager: { select: { fullName: true } },
        players: { select: { shirtNo: true, player: { select: { id: true, firstName: true, lastName: true, birthYear: true } } } },
        registrations: { select: { status: true, groupLabel: true, feePaidIqd: true, tournament: { select: { nameAr: true, status: true } } } },
        prizes: { select: { titleAr: true, category: true, rank: true, amountIqd: true, status: true, tournament: { select: { nameAr: true } } } },
      },
    });
    if (!t) throw new AppError(404, 'TEAM_NOT_FOUND', 'الفريق غير موجود.');
    const [matches, events] = await Promise.all([
      this.prisma.match.findMany({
        where: { OR: [{ homeTeamId: id }, { awayTeamId: id }] }, orderBy: { kickoffAt: 'asc' },
        select: { kickoffAt: true, resultStatus: true, homeTeamId: true, homeScore: true, awayScore: true, tournament: { select: { nameAr: true } }, homeTeam: { select: { nameAr: true } }, awayTeam: { select: { nameAr: true } } },
      }),
      this.prisma.matchEvent.groupBy({ by: ['playerId', 'type'], where: { teamId: id, playerId: { not: null }, match: { resultStatus: { in: [...COUNTED_STATUSES, 'provisional'] } } }, _count: { _all: true } }),
    ]);
    let w = 0, d = 0, l = 0, gf = 0, ga = 0;
    const counted = matches.filter((m) => (COUNTED_STATUSES as readonly string[]).includes(m.resultStatus) && m.homeScore !== null);
    for (const m of counted) {
      const mine = m.homeTeamId === id ? m.homeScore! : m.awayScore!;
      const theirs = m.homeTeamId === id ? m.awayScore! : m.homeScore!;
      gf += mine; ga += theirs;
      if (mine > theirs) w++; else if (mine === theirs) d++; else l++;
    }
    const ev = (pid: number, type: string) => events.find((e) => e.playerId === pid && e.type === type)?._count._all ?? 0;
    const yellow = events.filter((e) => e.type === 'yellow_card').reduce((s, e) => s + e._count._all, 0);
    const red = events.filter((e) => e.type === 'red_card').reduce((s, e) => s + e._count._all, 0);
    const form = counted.slice(-5).map((m) => {
      const mine = m.homeTeamId === id ? m.homeScore! : m.awayScore!, theirs = m.homeTeamId === id ? m.awayScore! : m.homeScore!;
      return mine > theirs ? 'ف' : mine === theirs ? 'ت' : 'خ';
    }).join(' ');
    const players = t.players.map((tp) => ({ ...tp.player, shirt: tp.shirtNo, goals: ev(tp.player.id, 'goal'), y: ev(tp.player.id, 'yellow_card'), r: ev(tp.player.id, 'red_card'), mvp: ev(tp.player.id, 'mvp') }))
      .sort((a, b) => b.goals - a.goals || (a.shirt ?? 99) - (b.shirt ?? 99));

    const insights: string[] = [];
    insights.push(`لعب الفريق ${counted.length} مباراة محتسبة: ${w} فوز، ${d} تعادل، ${l} خسارة (نسبة الفوز ${pct(w, counted.length)}%).`);
    if (players[0]?.goals) insights.push(`هداف الفريق «${playerName(players[0])}» بـ ${players[0].goals} أهداف.`);
    if (form) insights.push(`آخر النتائج (الأحدث يساراً): ${form}.`);
    if (!t.verifiedAt) insights.push('صفحة الفريق غير موثّقة بعد — التوثيق يزيد ثقة الجمهور والرعاة.');

    return {
      scopeLabel: `${t.nameAr}${t.city ? ` · ${t.city}` : ''}${t.ownerName ? ` · ${t.ownerName}` : ''}`, compare: false,
      kpis: [
        { label: 'اللاعبون', value: t.players.length, icon: 'users' },
        { label: 'المباريات', value: counted.length, sub: `${matches.length} في الجدول`, icon: 'whistle' },
        { label: 'فوز / تعادل / خسارة', value: `${w} / ${d} / ${l}`, sub: `نسبة الفوز ${pct(w, counted.length)}%`, icon: 'trophy', tone: 'gold' },
        { label: 'الأهداف', value: `${gf} : ${ga}`, sub: `الفارق ${gf - ga > 0 ? '+' : ''}${gf - ga}`, icon: 'ball' },
        { label: 'البطاقات', value: yellow + red, sub: `${yellow} صفراء · ${red} حمراء`, icon: 'flag', tone: red ? 'danger' : undefined },
        { label: 'البطولات', value: t.registrations.filter((r) => r.status === 'approved').length, sub: `${t.registrations.length} تسجيل`, icon: 'trophy' },
        { label: 'التوثيق', value: t.verifiedAt ? 'موثّق' : 'غير موثّق', sub: `المدير: ${t.manager.fullName}`, icon: 'shield', tone: t.verifiedAt ? 'info' : undefined },
      ],
      insights,
      sections: [
        {
          type: 'table', id: 'players', title: 'اللاعبون',
          columns: [{ key: 'shirt', label: 'الرقم', num: true }, { key: 'name', label: 'اللاعب' }, { key: 'age', label: 'العمر', num: true }, { key: 'goals', label: 'أهداف', num: true }, { key: 'y', label: 'صفراء', num: true }, { key: 'r', label: 'حمراء', num: true }, { key: 'mvp', label: 'أفضل لاعب', num: true }],
          rows: players.map((x) => ({ shirt: x.shirt, name: playerName(x), age: new Date().getFullYear() - x.birthYear, goals: x.goals, y: x.y, r: x.r, mvp: x.mvp })),
          empty: 'لا لاعبين في الفريق بعد.',
        },
        {
          type: 'table', id: 'matches', title: 'المباريات',
          columns: [{ key: 'when', label: 'الموعد' }, { key: 'tournament', label: 'البطولة' }, { key: 'opponent', label: 'المنافس' }, { key: 'side', label: 'الأرض' }, { key: 'score', label: 'النتيجة' }, { key: 'outcome', label: 'الحصيلة' }, { key: 'status', label: 'الحالة' }],
          rows: matches.map((m) => {
            const home = m.homeTeamId === id;
            const mine = home ? m.homeScore : m.awayScore, theirs = home ? m.awayScore : m.homeScore;
            return { when: at(m.kickoffAt), tournament: m.tournament.nameAr, opponent: home ? m.awayTeam.nameAr : m.homeTeam.nameAr, side: home ? 'مضيف' : 'ضيف', score: mine === null ? '—' : `${mine} - ${theirs}`, outcome: mine === null || theirs === null ? '—' : mine > theirs ? 'فوز' : mine === theirs ? 'تعادل' : 'خسارة', status: RESULT_STATUS_LABELS[m.resultStatus as ResultStatus] };
          }),
          empty: 'لا مباريات بعد.',
        },
        {
          type: 'table', id: 'registrations', title: 'البطولات',
          columns: [{ key: 'tournament', label: 'البطولة' }, { key: 'tstatus', label: 'حالة البطولة' }, { key: 'status', label: 'التسجيل' }, { key: 'group', label: 'المجموعة' }, { key: 'fee', label: 'المدفوع', num: true, unit: 'د.ع' }],
          rows: t.registrations.map((r) => ({ tournament: r.tournament.nameAr, tstatus: TOURNAMENT_STATUS_LABELS[r.tournament.status as TournamentStatus], status: REG_LABELS[r.status] ?? r.status, group: r.groupLabel ?? '—', fee: r.feePaidIqd ?? 0 })),
          empty: 'لم يسجّل في بطولة بعد.',
        },
        {
          type: 'table', id: 'prizes', title: 'الجوائز',
          columns: [{ key: 'tournament', label: 'البطولة' }, { key: 'title', label: 'الجائزة' }, { key: 'amount', label: 'القيمة', num: true, unit: 'د.ع' }, { key: 'status', label: 'الحالة' }],
          rows: t.prizes.map((x) => ({ tournament: x.tournament.nameAr, title: x.titleAr ?? `المركز ${x.rank}`, amount: x.amountIqd, status: PRIZE_STATUS_LABELS[x.status as PrizeStatus] })),
          empty: 'لا جوائز بعد.',
        },
      ],
    };
  }

  // ───────────── الرعاة ─────────────

  private async slideTotals(from: string, to: string, sponsorId: number | null, allowed: Ids) {
    const rows = await this.prisma.$queryRaw<{ impressions: bigint; clicks: bigint; devices: bigint }[]>`
      SELECT count(*) FILTER (WHERE e.type = 'impression') AS impressions, count(*) FILTER (WHERE e.type = 'click') AS clicks, count(DISTINCT e.device_id) AS devices
      FROM slide_events e JOIN hero_slides s ON s.id = e.slide_id
      WHERE e.day BETWEEN ${from}::date AND ${to}::date AND (s.sponsor_id IS NOT NULL OR s.type = 'sponsor')
        AND (${sponsorId}::int IS NULL OR s.sponsor_id = ${sponsorId}::int)
        AND (${allowed === null}::boolean OR s.sponsor_id = ANY(${allowed ?? []}::int[]))`;
    return { impressions: n(rows[0]?.impressions), clicks: n(rows[0]?.clicks), devices: n(rows[0]?.devices) };
  }

  private async slideDays(from: string, to: string, sponsorId: number | null, allowed: Ids) {
    const rows = await this.prisma.$queryRaw<{ day: string; type: string; n: number }[]>`
      SELECT to_char(e.day, 'YYYY-MM-DD') AS day, e.type::text AS type, count(*)::int AS n
      FROM slide_events e JOIN hero_slides s ON s.id = e.slide_id
      WHERE e.day BETWEEN ${from}::date AND ${to}::date AND (s.sponsor_id IS NOT NULL OR s.type = 'sponsor')
        AND (${sponsorId}::int IS NULL OR s.sponsor_id = ${sponsorId}::int)
        AND (${allowed === null}::boolean OR s.sponsor_id = ANY(${allowed ?? []}::int[]))
      GROUP BY 1, 2`;
    const imp = dailySeries(from, to, rows.filter((r) => r.type === 'impression'));
    const clk = dailySeries(from, to, rows.filter((r) => r.type === 'click'));
    return imp.map((p, i) => ({ x: p.x, impressions: p.y, clicks: clk[i].y }));
  }

  private async sponsorRanking(from: string, to: string, allowed: Ids, limit = 50) {
    const rows = await this.prisma.$queryRaw<{ id: number; slides: number; impressions: bigint; clicks: bigint }[]>`
      SELECT s.sponsor_id AS id, count(DISTINCT s.id)::int AS slides,
             count(*) FILTER (WHERE e.type = 'impression') AS impressions, count(*) FILTER (WHERE e.type = 'click') AS clicks
      FROM slide_events e JOIN hero_slides s ON s.id = e.slide_id
      WHERE e.day BETWEEN ${from}::date AND ${to}::date AND s.sponsor_id IS NOT NULL
        AND (${allowed === null}::boolean OR s.sponsor_id = ANY(${allowed ?? []}::int[]))
      GROUP BY 1 ORDER BY 3 DESC LIMIT ${limit}`;
    const names = await this.prisma.sponsor.findMany({ where: { id: { in: rows.map((r) => r.id) } }, select: { id: true, nameAr: true } });
    return rows.map((r) => ({ id: r.id, nameAr: names.find((x) => x.id === r.id)?.nameAr ?? `#${r.id}`, slides: r.slides, impressions: n(r.impressions), clicks: n(r.clicks), ctr: ctr(n(r.impressions), n(r.clicks)) }));
  }

  private async sponsors(p: Period, sponsorId: number | null, allowed: Ids): Promise<Body> {
    const [now, prev, days, bySlide, byTournament, ranking, requests, sponsor, activeSlides] = await Promise.all([
      this.slideTotals(p.from, p.to, sponsorId, allowed),
      this.slideTotals(p.prev.from, p.prev.to, sponsorId, allowed),
      this.slideDays(p.from, p.to, sponsorId, allowed),
      this.prisma.$queryRaw<{ id: number; impressions: bigint; clicks: bigint }[]>`
        SELECT s.id, count(*) FILTER (WHERE e.type = 'impression') AS impressions, count(*) FILTER (WHERE e.type = 'click') AS clicks
        FROM slide_events e JOIN hero_slides s ON s.id = e.slide_id
        WHERE e.day BETWEEN ${p.from}::date AND ${p.to}::date AND (s.sponsor_id IS NOT NULL OR s.type = 'sponsor')
          AND (${sponsorId}::int IS NULL OR s.sponsor_id = ${sponsorId}::int)
          AND (${allowed === null}::boolean OR s.sponsor_id = ANY(${allowed ?? []}::int[]))
        GROUP BY 1 ORDER BY 2 DESC LIMIT 50`,
      this.prisma.$queryRaw<{ id: number | null; impressions: bigint; clicks: bigint }[]>`
        SELECT s.tournament_id AS id, count(*) FILTER (WHERE e.type = 'impression') AS impressions, count(*) FILTER (WHERE e.type = 'click') AS clicks
        FROM slide_events e JOIN hero_slides s ON s.id = e.slide_id
        WHERE e.day BETWEEN ${p.from}::date AND ${p.to}::date AND (s.sponsor_id IS NOT NULL OR s.type = 'sponsor')
          AND (${sponsorId}::int IS NULL OR s.sponsor_id = ${sponsorId}::int)
          AND (${allowed === null}::boolean OR s.sponsor_id = ANY(${allowed ?? []}::int[]))
        GROUP BY 1 ORDER BY 2 DESC`,
      sponsorId === null ? this.sponsorRanking(p.from, p.to, allowed) : Promise.resolve([]),
      this.prisma.sponsorRequest.findMany({
        where: { createdAt: { gte: p.a, lt: p.b }, ...(sponsorId !== null ? { sponsorId } : allowed !== null ? { sponsorId: { in: allowed } } : {}) },
        orderBy: { createdAt: 'desc' }, take: 200,
        select: { orgName: true, titleAr: true, days: true, status: true, createdAt: true, tournament: { select: { nameAr: true } }, match: { select: { homeTeam: { select: { nameAr: true } }, awayTeam: { select: { nameAr: true } } } } },
      }),
      sponsorId !== null ? this.prisma.sponsor.findUnique({ where: { id: sponsorId }, select: { nameAr: true } }) : Promise.resolve(null),
      this.prisma.heroSlide.count({ where: { status: 'published', ...(sponsorId !== null ? { sponsorId } : allowed !== null ? { sponsorId: { in: allowed } } : { OR: [{ sponsorId: { not: null } }, { type: 'sponsor' }] }) } }),
    ]);
    const slideInfo = await this.prisma.heroSlide.findMany({ where: { id: { in: bySlide.map((s) => s.id) } }, select: { id: true, titleAr: true, type: true, status: true, sponsor: { select: { nameAr: true } }, tournament: { select: { nameAr: true } } } });
    const tNames = await this.prisma.tournament.findMany({ where: { id: { in: byTournament.filter((x) => x.id !== null).map((x) => x.id!) } }, select: { id: true, nameAr: true } });
    const c = ctr(now.impressions, now.clicks), cPrev = ctr(prev.impressions, prev.clicks);
    const best = days.reduce<{ x: string; v: number } | null>((b, d) => (d.impressions > (b?.v ?? 0) ? { x: d.x, v: d.impressions } : b), null);
    const accepted = requests.filter((r) => r.status === 'accepted').length;

    const insights: string[] = [];
    const dImp = delta(now.impressions, prev.impressions);
    insights.push(`وصلت الشرائح إلى ${iqd.format(now.devices)} جهازاً مختلفاً بـ ${iqd.format(now.impressions)} ظهور${dImp === null ? '' : ` (${dImp >= 0 ? '+' : ''}${dImp}% عن الفترة السابقة)`}.`);
    if (now.impressions) insights.push(`نسبة النقر ${c}%${cPrev ? ` مقابل ${cPrev}% في الفترة السابقة` : ''}.`);
    if (best) insights.push(`أعلى يوم ظهوراً: ${best.x} (${iqd.format(best.v)}).`);
    const topSlide = bySlide[0] && slideInfo.find((x) => x.id === bySlide[0].id);
    if (topSlide) insights.push(`أفضل شريحة: «${topSlide.titleAr}».`);
    if (!now.impressions) insights.push('لا ظهور للشرائح في هذه الفترة — تأكد أن الشريحة منشورة ومعتمدة وضمن مدة عرضها.');

    const sections: Section[] = [
      { type: 'series', id: 'impressions', title: 'الظهور يوماً بيوم', label: 'مرات الظهور', points: days.map((d) => ({ x: d.x, y: d.impressions })) },
      { type: 'series', id: 'clicks', title: 'النقرات يوماً بيوم', label: 'النقرات', color: '#8A6A00', points: days.map((d) => ({ x: d.x, y: d.clicks })) },
      {
        type: 'table', id: 'slides', title: 'الأداء حسب الشريحة',
        columns: [{ key: 'title', label: 'الشريحة' }, ...(sponsorId === null ? [{ key: 'sponsor', label: 'الراعي' }] : []), { key: 'type', label: 'النوع' }, { key: 'tournament', label: 'البطولة' }, { key: 'status', label: 'الحالة' }, { key: 'impressions', label: 'الظهور', num: true }, { key: 'clicks', label: 'النقرات', num: true }, { key: 'ctr', label: 'نسبة النقر', num: true, unit: '%' }],
        rows: bySlide.map((r) => {
          const s = slideInfo.find((x) => x.id === r.id);
          return { title: s?.titleAr ?? `#${r.id}`, sponsor: s?.sponsor?.nameAr ?? '—', type: s ? SLIDE_TYPE_LABELS[s.type as SlideType] : '—', tournament: s?.tournament?.nameAr ?? 'عام', status: s ? CONTENT_STATUS_LABELS[s.status as ContentStatus] : '—', impressions: n(r.impressions), clicks: n(r.clicks), ctr: ctr(n(r.impressions), n(r.clicks)) };
        }),
        total: { title: 'المجموع', impressions: now.impressions, clicks: now.clicks, ctr: c }, empty: 'لا ظهور في الفترة.',
      },
      {
        type: 'table', id: 'tournaments', title: 'الأداء حسب البطولة',
        columns: [{ key: 'name', label: 'البطولة' }, { key: 'impressions', label: 'الظهور', num: true }, { key: 'clicks', label: 'النقرات', num: true }, { key: 'ctr', label: 'نسبة النقر', num: true, unit: '%' }, { key: 'share', label: 'الحصة', num: true, unit: '%' }],
        rows: byTournament.map((r) => ({ name: r.id === null ? 'شرائح عامة (بلا بطولة)' : tNames.find((x) => x.id === r.id)?.nameAr ?? `#${r.id}`, impressions: n(r.impressions), clicks: n(r.clicks), ctr: ctr(n(r.impressions), n(r.clicks)), share: pct(n(r.impressions), now.impressions) })),
        empty: 'لا بيانات.',
      },
    ];
    if (sponsorId === null) {
      sections.push({
        type: 'table', id: 'ranking', title: 'ترتيب الرعاة',
        columns: [{ key: 'pos', label: '#', num: true }, { key: 'name', label: 'الراعي' }, { key: 'slides', label: 'الشرائح', num: true }, { key: 'impressions', label: 'الظهور', num: true }, { key: 'clicks', label: 'النقرات', num: true }, { key: 'ctr', label: 'نسبة النقر', num: true, unit: '%' }, { key: 'share', label: 'حصة الظهور', num: true, unit: '%' }],
        rows: ranking.map((r, i) => ({ pos: i + 1, name: r.nameAr, slides: r.slides, impressions: r.impressions, clicks: r.clicks, ctr: r.ctr, share: pct(r.impressions, now.impressions) })),
        empty: 'لا بيانات.',
      });
    }
    // الراعي الدائم (الجلسة 24): الفقاعة وشريحته الثابتة — منفصلة عن أرقام الشرائح أعلاه
    const permanent = await this.prisma.$queryRaw<{ id: number; label: string; sponsor: string | null; bv: bigint; reach: bigint; bc: bigint; bd: bigint; sv: bigint; sc: bigint }[]>`
      SELECT b.id, b.label_ar AS label, sp.name_ar AS sponsor,
             count(*) FILTER (WHERE e.placement = 'bubble' AND e.type = 'impression') AS bv,
             count(DISTINCT e.device_id) FILTER (WHERE e.placement = 'bubble' AND e.type = 'impression') AS reach,
             count(*) FILTER (WHERE e.placement = 'bubble' AND e.type = 'click') AS bc,
             count(*) FILTER (WHERE e.placement = 'bubble' AND e.type = 'dismiss') AS bd,
             count(*) FILTER (WHERE e.placement = 'slide' AND e.type = 'impression') AS sv,
             count(*) FILTER (WHERE e.placement = 'slide' AND e.type = 'click') AS sc
      FROM banner_events e JOIN sponsor_banners b ON b.id = e.banner_id LEFT JOIN sponsors sp ON sp.id = b.sponsor_id
      WHERE e.day BETWEEN ${p.from}::date AND ${p.to}::date
        AND (${sponsorId}::int IS NULL OR b.sponsor_id = ${sponsorId}::int)
        AND (${allowed === null}::boolean OR b.sponsor_id = ANY(${allowed ?? []}::int[]))
      GROUP BY 1, 2, 3 ORDER BY 4 DESC`;
    if (permanent.length) {
      const bv = permanent.reduce((a, r) => a + n(r.bv), 0), bc = permanent.reduce((a, r) => a + n(r.bc), 0);
      insights.push(`الراعي الدائم: الفقاعة ظهرت ${iqd.format(bv)} مرة بنسبة نقر ${ctr(bv, bc)}%.`);
    }
    sections.push({
      type: 'table', id: 'permanent', title: 'الراعي الدائم — الفقاعة والشريحة الثابتة',
      columns: [{ key: 'label', label: 'اللوحة' }, ...(sponsorId === null ? [{ key: 'sponsor', label: 'الراعي' }] : []), { key: 'bv', label: 'ظهور الفقاعة', num: true }, { key: 'reach', label: 'أجهزة', num: true }, { key: 'bc', label: 'نقرات الفقاعة', num: true }, { key: 'bctr', label: 'نسبة النقر', num: true, unit: '%' }, { key: 'bd', label: 'أُغلقت بـ ✕', num: true }, { key: 'sv', label: 'ظهور الشريحة', num: true }, { key: 'sc', label: 'نقرات الشريحة', num: true }],
      rows: permanent.map((r) => ({ label: r.label, sponsor: r.sponsor ?? '—', bv: n(r.bv), reach: n(r.reach), bc: n(r.bc), bctr: ctr(n(r.bv), n(r.bc)), bd: n(r.bd), sv: n(r.sv), sc: n(r.sc) })),
      empty: 'لا ظهور للراعي الدائم في الفترة.',
    });
    sections.push({
      type: 'table', id: 'requests', title: 'طلبات رعاية الأحداث في الفترة',
      columns: [{ key: 'when', label: 'التاريخ' }, { key: 'org', label: 'الجهة' }, { key: 'title', label: 'الشريحة' }, { key: 'event', label: 'الحدث' }, { key: 'days', label: 'الأيام', num: true }, { key: 'status', label: 'الحالة' }],
      rows: requests.map((r) => ({ when: dayOf(r.createdAt), org: r.orgName, title: r.titleAr, event: r.match ? `${r.tournament.nameAr}: ${r.match.homeTeam.nameAr} × ${r.match.awayTeam.nameAr}` : r.tournament.nameAr, days: r.days, status: SPONSOR_REQUEST_STATUS_LABELS[r.status as SponsorRequestStatus] ?? r.status })),
      empty: 'لا طلبات رعاية في الفترة.',
    });

    return {
      scopeLabel: sponsor?.nameAr ?? (allowed === null ? 'كل الرعاة' : 'رعاتي'), compare: true,
      kpis: [
        { label: 'مرات الظهور', value: iqd.format(now.impressions), delta: dImp, sub: `السابقة ${iqd.format(prev.impressions)}`, icon: 'eye' },
        { label: 'النقرات', value: iqd.format(now.clicks), delta: delta(now.clicks, prev.clicks), sub: `السابقة ${iqd.format(prev.clicks)}`, icon: 'click', tone: 'gold' },
        { label: 'نسبة النقر', value: `${c}%`, delta: delta(c, cPrev), sub: `السابقة ${cPrev}%`, icon: 'percent', tone: 'info' },
        { label: 'أجهزة وصلتها الشرائح', value: iqd.format(now.devices), delta: delta(now.devices, prev.devices), icon: 'device' },
        { label: 'شرائح منشورة الآن', value: activeSlides, icon: 'slides' },
        { label: 'طلبات رعاية مقبولة', value: accepted, sub: `من ${requests.length} طلب`, icon: 'inbox' },
      ],
      insights, sections,
    };
  }

  // ───────────── المالي ─────────────

  private async finance(p: Period): Promise<Body> {
    const [tournaments, prizes, deliveredInPeriod, drawPrizes, requests, leads] = await Promise.all([
      this.prisma.tournament.findMany({
        where: { status: { not: 'cancelled' } }, orderBy: { id: 'desc' },
        select: { id: true, nameAr: true, status: true, feesEnabled: true, entryFeeIqd: true, registrations: { where: { status: 'approved' }, select: { feePaidIqd: true } }, prizes: { select: { amountIqd: true, status: true } } },
      }),
      this.prisma.prize.groupBy({ by: ['status'], _sum: { amountIqd: true }, _count: { _all: true } }),
      this.prisma.prize.aggregate({ where: { deliveredAt: { gte: p.a, lt: p.b } }, _sum: { amountIqd: true }, _count: { _all: true } }),
      this.prisma.fanDrawPrize.findMany({ select: { amountIqd: true, deliveredAt: true, winnerName: true, sponsor: { select: { nameAr: true } }, draw: { select: { status: true } } } }),
      this.prisma.sponsorRequest.groupBy({ by: ['status'], where: { createdAt: { gte: p.a, lt: p.b } }, _count: { _all: true }, _sum: { days: true } }),
      this.prisma.sponsorLead.count({ where: { createdAt: { gte: p.a, lt: p.b } } }),
    ]);
    const rows = tournaments.map((t) => {
      const teams = t.registrations.length;
      const paid = t.registrations.filter((r) => (r.feePaidIqd ?? 0) > 0).length;
      const collected = t.registrations.reduce((s, r) => s + (r.feePaidIqd ?? 0), 0);
      const expected = t.feesEnabled ? t.entryFeeIqd * teams : 0;
      return { name: t.nameAr, status: TOURNAMENT_STATUS_LABELS[t.status as TournamentStatus], fees: t.feesEnabled ? 'مفعّلة' : 'مجاني', fee: t.feesEnabled ? t.entryFeeIqd : 0, teams, paid, collected, expected, outstanding: Math.max(0, expected - collected), prizes: t.prizes.reduce((s, x) => s + x.amountIqd, 0) };
    });
    const sum = (k: 'collected' | 'expected' | 'outstanding' | 'prizes') => rows.reduce((s, r) => s + r[k], 0);
    const pr = (st: string) => prizes.find((x) => x.status === st);
    const prizeTotal = prizes.reduce((s, x) => s + n(x._sum.amountIqd), 0);
    const prizeDelivered = n(pr('delivered')?._sum.amountIqd) + n(pr('confirmed')?._sum.amountIqd);
    const drawTotal = drawPrizes.reduce((s, x) => s + x.amountIqd, 0);
    const bySponsor = new Map<string, { count: number; value: number; delivered: number }>();
    for (const x of drawPrizes) {
      const k = x.sponsor?.nameAr ?? 'ساحة';
      const v = bySponsor.get(k) ?? { count: 0, value: 0, delivered: 0 };
      v.count++; v.value += x.amountIqd; if (x.deliveredAt) v.delivered += x.amountIqd;
      bySponsor.set(k, v);
    }
    const reqCount = (s: string) => requests.find((r) => r.status === s)?._count._all ?? 0;
    const reqDays = requests.find((r) => r.status === 'accepted')?._sum.days ?? 0;

    const insights: string[] = [];
    insights.push(`نسبة تحصيل الرسوم ${pct(sum('collected'), sum('expected'))}% (${money(sum('collected'))} من ${money(sum('expected'))}).`);
    if (sum('outstanding')) insights.push(`مبالغ غير محصّلة ${money(sum('outstanding'))} — راجع «رسوم الاشتراك» لكل بطولة.`);
    insights.push(`سُلّم ${pct(prizeDelivered, prizeTotal)}% من قيمة جوائز البطولات (${money(prizeDelivered)} من ${money(prizeTotal)}).`);
    if (reqCount('accepted')) insights.push(`قُبل ${reqCount('accepted')} طلب رعاية في الفترة بمجموع ${reqDays} يوم ظهور.`);

    return {
      scopeLabel: 'كل المنصة', compare: false,
      kpis: [
        { label: 'رسوم محصّلة', value: money(sum('collected')), sub: 'تراكمي', icon: 'coins', tone: 'gold' },
        { label: 'رسوم متوقعة', value: money(sum('expected')), sub: `التحصيل ${pct(sum('collected'), sum('expected'))}%`, icon: 'coins' },
        { label: 'غير محصّلة', value: money(sum('outstanding')), icon: 'clock', tone: sum('outstanding') ? 'danger' : undefined },
        { label: 'جوائز البطولات', value: money(prizeTotal), sub: `سُلّم ${money(prizeDelivered)}`, icon: 'gift' },
        { label: 'سُلّم في الفترة', value: money(n(deliveredInPeriod._sum.amountIqd)), sub: `${deliveredInPeriod._count._all} جائزة`, icon: 'check', tone: 'info' },
        { label: 'جوائز قرعة المشجعين', value: money(drawTotal), sub: `${drawPrizes.length} جائزة`, icon: 'ball' },
        { label: 'طلبات رعاية مقبولة', value: reqCount('accepted'), sub: `${reqCount('pending')} قيد المراجعة`, icon: 'inbox' },
        { label: 'طلبات «كن راعياً»', value: leads, sub: 'في الفترة', icon: 'handshake' },
      ],
      insights,
      sections: [
        {
          type: 'table', id: 'fees', title: 'الرسوم والجوائز لكل بطولة (تراكمي)', note: 'المتوقع = الرسوم × الفرق المعتمدة (للبطولات المفعّلة رسومها).',
          columns: [{ key: 'name', label: 'البطولة' }, { key: 'status', label: 'الحالة' }, { key: 'fees', label: 'الرسوم' }, { key: 'fee', label: 'رسم الفريق', num: true, unit: 'د.ع' }, { key: 'teams', label: 'الفرق', num: true }, { key: 'paid', label: 'دفعوا', num: true }, { key: 'collected', label: 'المحصّل', num: true, unit: 'د.ع' }, { key: 'expected', label: 'المتوقع', num: true, unit: 'د.ع' }, { key: 'outstanding', label: 'المتبقي', num: true, unit: 'د.ع' }, { key: 'prizes', label: 'الجوائز', num: true, unit: 'د.ع' }],
          rows, total: { name: 'المجموع', collected: sum('collected'), expected: sum('expected'), outstanding: sum('outstanding'), prizes: sum('prizes') },
        },
        { type: 'bars', id: 'prize-status', title: 'جوائز البطولات حسب الحالة', unit: ' د.ع', rows: (['pending', 'awarded', 'delivered', 'confirmed'] as PrizeStatus[]).map((s) => ({ label: PRIZE_STATUS_LABELS[s], value: n(pr(s)?._sum.amountIqd), note: `${pr(s)?._count._all ?? 0} جائزة` })) },
        {
          type: 'table', id: 'draw-sponsors', title: 'جوائز قرعة المشجعين حسب الراعي المساهم',
          columns: [{ key: 'sponsor', label: 'الراعي' }, { key: 'count', label: 'الجوائز', num: true }, { key: 'value', label: 'القيمة', num: true, unit: 'د.ع' }, { key: 'delivered', label: 'سُلّم', num: true, unit: 'د.ع' }],
          rows: [...bySponsor.entries()].map(([sponsor, v]) => ({ sponsor, ...v })).sort((a, b) => b.value - a.value),
          total: { sponsor: 'المجموع', value: drawTotal }, empty: 'لا جوائز قرعة.',
        },
        { type: 'bars', id: 'requests', title: 'طلبات رعاية الأحداث في الفترة', rows: (['pending', 'accepted', 'rejected', 'cancelled'] as SponsorRequestStatus[]).map((s) => ({ label: SPONSOR_REQUEST_STATUS_LABELS[s], value: reqCount(s) })) },
      ],
    };
  }

  // ───────────── قرعة المشجعين ─────────────

  private async draws(p: Period, sponsorId: number | null, allowed: Ids, admin: boolean): Promise<Body> {
    const sp = sponsorId !== null ? [sponsorId] : allowed;
    const where = sp === null ? {} : { OR: [{ prizes: { some: { sponsorId: { in: sp } } } }, { goals: { some: { sponsorId: { in: sp } } } }] };
    const draws = await this.prisma.fanDraw.findMany({
      where, orderBy: { drawAt: 'desc' }, take: 100,
      select: {
        id: true, titleAr: true, status: true, drawAt: true, openedAt: true, entriesCount: true, operatorOnly: true, operators: true, _count: { select: { entries: true } },
        prizes: { orderBy: { rank: 'asc' }, select: { rank: true, titleAr: true, amountIqd: true, winnerName: true, winnerPhone: true, deliveredAt: true, sponsorId: true, sponsor: { select: { nameAr: true } } } },
        goals: { select: { metric: true, target: true, sponsorId: true, sponsor: { select: { nameAr: true } } } },
      },
    });
    const ids = draws.map((d) => d.id);
    const [entryDays, ops]: [{ day: string; n: number }[], { operator: string | null; _count: { _all: number } }[]] = ids.length ? await Promise.all([
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char((created_at AT TIME ZONE 'Asia/Baghdad')::date, 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM fan_draw_entries WHERE draw_id = ANY(${ids}::int[]) AND created_at >= ${p.a} AND created_at < ${p.b} GROUP BY 1`,
      this.prisma.fanDrawEntry.groupBy({ by: ['operator'], where: { drawId: { in: ids } }, _count: { _all: true } }),
    ]) : [[], []];
    const entriesPeriod = entryDays.reduce((s, r) => s + r.n, 0);

    // التقدّم نحو الأهداف (الظهور والنقرات منذ تشغيل القرعة)
    const goalRows: Record<string, Cell>[] = [];
    for (const d of draws) {
      for (const g of d.goals) {
        let progress = d.status === 'drawn' ? d.entriesCount : d._count.entries;
        if (g.metric !== 'entries') {
          const since = d.openedAt ?? new Date();
          const [r] = await this.prisma.$queryRaw<{ n: bigint }[]>`
            SELECT count(*) AS n FROM slide_events e JOIN hero_slides s ON s.id = e.slide_id
            WHERE e.created_at >= ${since} AND e.type::text = ${g.metric === 'impressions' ? 'impression' : 'click'}
              AND (${g.sponsorId}::int IS NULL OR s.sponsor_id = ${g.sponsorId}::int)`;
          progress = n(r?.n);
        }
        goalRows.push({ draw: d.titleAr, sponsor: g.sponsor?.nameAr ?? 'كل الرعاة', metric: GOAL_LABELS[g.metric] ?? g.metric, target: g.target, progress, pct: Math.min(100, Math.floor((progress / g.target) * 100)), met: progress >= g.target ? 'تحقق ✓' : 'لم يتحقق' });
      }
    }
    const winners = draws.flatMap((d) => d.prizes.filter((x) => x.winnerName).map((x) => ({ d, x })));
    const allPrizes = draws.flatMap((d) => d.prizes).filter((x) => sp === null || (x.sponsorId !== null && sp.includes(x.sponsorId)));
    const value = allPrizes.reduce((s, x) => s + x.amountIqd, 0);
    const delivered = allPrizes.filter((x) => x.deliveredAt).length;
    const opsTotal = ops.reduce((s, o) => s + o._count._all, 0);
    const scope = sponsorId !== null ? (await this.prisma.sponsor.findUnique({ where: { id: sponsorId }, select: { nameAr: true } }))?.nameAr ?? '—' : sp === null ? 'كل القرعات' : 'قرعاتي';

    const insights: string[] = [];
    insights.push(`${draws.length} قرعة، و${iqd.format(entriesPeriod)} اشتراك جديد في الفترة.`);
    const met = goalRows.filter((g) => g.met === 'تحقق ✓').length;
    if (goalRows.length) insights.push(`تحقق ${met} من ${goalRows.length} هدفاً للرعاة.`);
    const top = [...ops].sort((a, b) => b._count._all - a._count._all)[0];
    if (top && opsTotal) insights.push(`أكثر الشبكات مشاركة: ${top.operator ? PHONE_OPERATOR_LABELS[top.operator as PhoneOperator] ?? top.operator : 'غير معروفة'} (${pct(top._count._all, opsTotal)}%).`);
    if (winners.length) insights.push(`${winners.length} فائزاً، سُلّمت جوائز ${winners.filter((w) => w.x.deliveredAt).length} منهم.`);

    return {
      scopeLabel: scope, compare: false,
      kpis: [
        { label: 'القرعات', value: draws.length, sub: `${draws.filter((d) => d.status === 'open').length} جارية · ${draws.filter((d) => d.status === 'drawn').length} سُحبت`, icon: 'ball' },
        { label: 'اشتراكات الفترة', value: iqd.format(entriesPeriod), icon: 'users', tone: 'gold' },
        { label: 'كل المشتركين', value: iqd.format(opsTotal), icon: 'users' },
        { label: 'أهداف الرعاة', value: `${met}/${goalRows.length}`, sub: 'تحققت', icon: 'check', tone: 'info' },
        { label: 'قيمة الجوائز', value: money(value), sub: `${allPrizes.length} جائزة`, icon: 'gift' },
        { label: 'سُلّمت', value: delivered, sub: `من ${winners.length} فائز`, icon: 'check' },
      ],
      insights,
      sections: [
        { type: 'series', id: 'entries', title: 'الاشتراكات يوماً بيوم', label: 'اشتراكات', points: dailySeries(p.from, p.to, entryDays) },
        { type: 'bars', id: 'operators', title: 'المشتركون حسب الشبكة', rows: ops.map((o) => ({ label: o.operator ? PHONE_OPERATOR_LABELS[o.operator as PhoneOperator] ?? o.operator : 'غير معروفة', value: o._count._all, note: `${pct(o._count._all, opsTotal)}%` })).sort((a, b) => b.value - a.value) },
        {
          type: 'table', id: 'draws', title: 'القرعات',
          columns: [{ key: 'title', label: 'القرعة' }, { key: 'status', label: 'الحالة' }, { key: 'drawAt', label: 'موعد السحب' }, { key: 'exclusive', label: 'الحصرية' }, { key: 'entries', label: 'المشتركون', num: true }, { key: 'prizes', label: 'الجوائز', num: true }, { key: 'value', label: 'القيمة', num: true, unit: 'د.ع' }],
          rows: draws.map((d) => ({ title: d.titleAr, status: DRAW_STATUS[d.status] ?? d.status, drawAt: at(d.drawAt), exclusive: d.operatorOnly ? d.operators.map((o) => PHONE_OPERATOR_LABELS[o as PhoneOperator] ?? o).join(' و') : 'للجميع', entries: d.status === 'drawn' ? d.entriesCount : d._count.entries, prizes: d.prizes.length, value: d.prizes.reduce((s, x) => s + x.amountIqd, 0) })),
          empty: 'لا قرعات.',
        },
        {
          type: 'table', id: 'goals', title: 'أهداف الرعاة', note: 'الظهور والنقرات تُحسب منذ أول تشغيل للقرعة.',
          columns: [{ key: 'draw', label: 'القرعة' }, { key: 'sponsor', label: 'الراعي' }, { key: 'metric', label: 'المقياس' }, { key: 'target', label: 'الهدف', num: true }, { key: 'progress', label: 'المتحقق', num: true }, { key: 'pct', label: 'النسبة', num: true, unit: '%' }, { key: 'met', label: 'الحالة' }],
          rows: goalRows, empty: 'لا أهداف.',
        },
        {
          type: 'table', id: 'winners', title: 'الفائزون والتسليم',
          columns: [{ key: 'draw', label: 'القرعة' }, { key: 'prize', label: 'المركز' }, { key: 'title', label: 'الجائزة' }, { key: 'sponsor', label: 'الراعي' }, { key: 'winner', label: 'الفائز' }, { key: 'phone', label: 'الرقم' }, { key: 'delivered', label: 'التسليم' }],
          rows: winners.map(({ d, x }) => ({ draw: d.titleAr, prize: drawPrizeLabel(x.rank), title: x.titleAr, sponsor: x.sponsor?.nameAr ?? 'ساحة', winner: x.winnerName, phone: admin ? x.winnerPhone : maskPhone(x.winnerPhone), delivered: x.deliveredAt ? `سُلّمت ${dayOf(x.deliveredAt)}` : 'لم تُسلَّم' })),
          empty: 'لم تُسحب أي قرعة بعد.',
        },
      ],
    };
  }

  // ───────────── المحتوى ─────────────

  private async content(p: Period): Promise<Body> {
    const [posts, slides, publishedDays, created, review, latest] = await Promise.all([
      this.prisma.post.groupBy({ by: ['type', 'status'], _count: { _all: true } }),
      this.prisma.heroSlide.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char((published_at AT TIME ZONE 'Asia/Baghdad')::date, 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM posts WHERE published_at >= ${p.a} AND published_at < ${p.b} GROUP BY 1`,
      this.prisma.post.findMany({ where: { createdAt: { gte: p.a, lt: p.b } }, select: { status: true, author: { select: { fullName: true } } } }),
      Promise.all([
        this.prisma.post.findMany({ where: { status: 'review' }, orderBy: { updatedAt: 'asc' }, take: 50, select: { titleAr: true, type: true, updatedAt: true, author: { select: { fullName: true } } } }),
        this.prisma.heroSlide.findMany({ where: { status: 'review' }, orderBy: { updatedAt: 'asc' }, take: 50, select: { titleAr: true, type: true, updatedAt: true, createdBy: { select: { fullName: true } } } }),
      ]),
      this.prisma.post.findMany({ where: { publishedAt: { gte: p.a, lt: p.b } }, orderBy: { publishedAt: 'desc' }, take: 30, select: { titleAr: true, type: true, publishedAt: true, author: { select: { fullName: true } } } }),
    ]);
    const prevPublished = await this.prisma.post.count({ where: { publishedAt: { gte: startOf(p.prev.from), lt: p.a } } });
    const publishedNow = publishedDays.reduce((s, r) => s + r.n, 0);
    const pc = (type: string, status: string) => posts.find((x) => x.type === type && x.status === status)?._count._all ?? 0;
    const sc = (status: string) => slides.find((x) => x.status === status)?._count._all ?? 0;
    const authors = new Map<string, { created: number; published: number }>();
    for (const x of created) {
      const k = x.author?.fullName ?? '—';
      const v = authors.get(k) ?? { created: 0, published: 0 };
      v.created++; if (x.status === 'published') v.published++;
      authors.set(k, v);
    }
    const pending = [
      ...review[0].map((x) => ({ kind: x.type === 'news' ? 'خبر' : 'صفحة', title: x.titleAr, by: x.author?.fullName ?? '—', since: x.updatedAt })),
      ...review[1].map((x) => ({ kind: `شريحة: ${SLIDE_TYPE_LABELS[x.type as SlideType]}`, title: x.titleAr, by: x.createdBy?.fullName ?? '—', since: x.updatedAt })),
    ].sort((a, b) => a.since.getTime() - b.since.getTime());
    const STATUSES: ContentStatus[] = ['draft', 'review', 'published', 'archived'];

    const insights: string[] = [];
    const dPub = delta(publishedNow, prevPublished);
    insights.push(`نُشر ${publishedNow} خبر/صفحة في الفترة${dPub === null ? '' : ` (${dPub >= 0 ? '+' : ''}${dPub}% عن الفترة السابقة)`}.`);
    if (pending.length) insights.push(`${pending.length} عنصر قيد المراجعة، أقدمها منذ ${dayOf(pending[0].since)}.`);
    const topAuthor = [...authors.entries()].sort((a, b) => b[1].created - a[1].created)[0];
    if (topAuthor) insights.push(`الأكثر كتابة في الفترة: ${topAuthor[0]} (${topAuthor[1].created}).`);

    return {
      scopeLabel: 'كل المنصة', compare: true,
      kpis: [
        { label: 'نُشر في الفترة', value: publishedNow, delta: dPub, icon: 'news' },
        { label: 'أخبار منشورة', value: pc('news', 'published'), sub: 'الإجمالي', icon: 'news', tone: 'info' },
        { label: 'صفحات منشورة', value: pc('page', 'published'), icon: 'news' },
        { label: 'قيد المراجعة', value: pending.length, icon: 'clock', tone: pending.length ? 'gold' : undefined },
        { label: 'مسودات', value: pc('news', 'draft') + pc('page', 'draft'), icon: 'news' },
        { label: 'شرائح منشورة', value: sc('published'), sub: `${sc('review')} قيد المراجعة`, icon: 'slides' },
      ],
      insights,
      sections: [
        { type: 'series', id: 'published', title: 'النشر يوماً بيوم', label: 'منشورات', points: dailySeries(p.from, p.to, publishedDays) },
        { type: 'bars', id: 'posts', title: 'الأخبار والصفحات حسب الحالة', rows: STATUSES.map((s) => ({ label: CONTENT_STATUS_LABELS[s], value: pc('news', s) + pc('page', s), note: `${pc('news', s)} خبر · ${pc('page', s)} صفحة` })) },
        { type: 'bars', id: 'slides', title: 'الشرائح حسب الحالة', rows: STATUSES.map((s) => ({ label: CONTENT_STATUS_LABELS[s], value: sc(s) })) },
        {
          type: 'table', id: 'authors', title: 'الكتّاب في الفترة',
          columns: [{ key: 'name', label: 'الكاتب' }, { key: 'created', label: 'كتب', num: true }, { key: 'published', label: 'منشور منها', num: true }],
          rows: [...authors.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.created - a.created), empty: 'لا كتابة جديدة في الفترة.',
        },
        {
          type: 'table', id: 'pending', title: 'ينتظر المراجعة (الأقدم أولاً)',
          columns: [{ key: 'kind', label: 'النوع' }, { key: 'title', label: 'العنوان' }, { key: 'by', label: 'الكاتب' }, { key: 'since', label: 'منذ' }],
          rows: pending.map((x) => ({ ...x, since: at(x.since) })), empty: 'لا شيء ينتظر المراجعة.',
        },
        {
          type: 'table', id: 'latest', title: 'آخر المنشور في الفترة',
          columns: [{ key: 'when', label: 'التاريخ' }, { key: 'type', label: 'النوع' }, { key: 'title', label: 'العنوان' }, { key: 'by', label: 'الكاتب' }],
          rows: latest.map((x) => ({ when: at(x.publishedAt), type: x.type === 'news' ? 'خبر' : 'صفحة', title: x.titleAr, by: x.author?.fullName ?? '—' })), empty: 'لم يُنشر شيء في الفترة.',
        },
      ],
    };
  }

  // ───────────── المستخدمون والنمو ─────────────

  private async users(p: Period): Promise<Body> {
    const year = new Date().getFullYear();
    const [byStatus, signups, prev, ops, roles, ages, push, mfa, guardians] = await Promise.all([
      this.prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char((created_at AT TIME ZONE 'Asia/Baghdad')::date, 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM users WHERE created_at >= ${p.a} AND created_at < ${p.b} GROUP BY 1`,
      this.prisma.user.count({ where: { createdAt: { gte: startOf(p.prev.from), lt: p.a } } }),
      this.prisma.$queryRaw<{ op: string | null; n: number }[]>`
        SELECT CASE substring(phone from 5 for 2) WHEN '77' THEN 'asiacell' WHEN '78' THEN 'zain' WHEN '79' THEN 'zain' WHEN '75' THEN 'korek' END AS op, count(*)::int AS n
        FROM users WHERE phone IS NOT NULL AND status <> 'deleted' GROUP BY 1`,
      this.prisma.userRole.groupBy({ by: ['role'], _count: { _all: true } }),
      this.prisma.$queryRaw<{ band: string; n: number }[]>`
        SELECT CASE WHEN birth_year IS NULL THEN 'unknown' WHEN ${year} - birth_year < 14 THEN 'a' WHEN ${year} - birth_year < 18 THEN 'b'
                    WHEN ${year} - birth_year < 25 THEN 'c' WHEN ${year} - birth_year < 35 THEN 'd' ELSE 'e' END AS band, count(*)::int AS n
        FROM users WHERE status <> 'deleted' GROUP BY 1`,
      this.prisma.pushToken.findMany({ where: { disabledAt: null }, distinct: ['userId'], select: { userId: true } }),
      this.prisma.user.count({ where: { totpEnabled: true } }),
      this.prisma.user.count({ where: { wards: { some: {} } } }),
    ]);
    const st = (s: string) => byStatus.find((x) => x.status === s)?._count._all ?? 0;
    const total = st('active') + st('pending_guardian') + st('suspended');
    const newNow = signups.reduce((s, r) => s + r.n, 0);
    const minors = ages.filter((a) => a.band === 'a' || a.band === 'b').reduce((s, a) => s + a.n, 0);
    const opsTotal = ops.reduce((s, o) => s + o.n, 0);
    const BANDS: [string, string][] = [['a', 'أقل من 14'], ['b', '14–17'], ['c', '18–24'], ['d', '25–34'], ['e', '35 فأكثر'], ['unknown', 'غير محدد']];
    const STATUS: [string, string][] = [['active', 'فعّال'], ['pending_guardian', 'بانتظار ولي الأمر'], ['suspended', 'موقوف'], ['deleted', 'محذوف']];

    const insights: string[] = [];
    const d = delta(newNow, prev);
    insights.push(`${newNow} تسجيل جديد في الفترة${d === null ? '' : ` (${d >= 0 ? '+' : ''}${d}%)`}، والإجمالي ${iqd.format(total)} حساباً.`);
    insights.push(`${pct(push.length, total)}% من الحسابات فعّلت إشعارات الهاتف (${push.length}).`);
    if (st('pending_guardian')) insights.push(`${st('pending_guardian')} حساب قاصر ينتظر موافقة ولي أمره.`);

    return {
      scopeLabel: 'كل المنصة', compare: true,
      kpis: [
        { label: 'تسجيلات الفترة', value: newNow, delta: d, icon: 'users' },
        { label: 'كل الحسابات', value: iqd.format(total), sub: `${st('active')} فعّال`, icon: 'users', tone: 'info' },
        { label: 'قاصرون', value: minors, sub: `${guardians} ولي أمر`, icon: 'shield' },
        { label: 'بانتظار ولي الأمر', value: st('pending_guardian'), icon: 'clock', tone: st('pending_guardian') ? 'gold' : undefined },
        { label: 'إشعارات الهاتف', value: push.length, sub: `${pct(push.length, total)}%`, icon: 'device' },
        { label: 'تحقق ثنائي مفعّل', value: mfa, sub: 'حسابات الإدارة', icon: 'shield' },
      ],
      insights,
      sections: [
        { type: 'series', id: 'signups', title: 'التسجيلات يوماً بيوم', label: 'تسجيلات', points: dailySeries(p.from, p.to, signups) },
        { type: 'bars', id: 'operators', title: 'الحسابات حسب شبكة الهاتف', rows: ops.map((o) => ({ label: o.op ? PHONE_OPERATOR_LABELS[o.op as PhoneOperator] : 'أخرى', value: o.n, note: `${pct(o.n, opsTotal)}%` })).sort((a, b) => b.value - a.value) },
        { type: 'bars', id: 'ages', title: 'الفئات العمرية', rows: BANDS.map(([k, label]) => ({ label, value: ages.find((a) => a.band === k)?.n ?? 0 })) },
        { type: 'bars', id: 'status', title: 'الحسابات حسب الحالة', rows: STATUS.map(([k, label]) => ({ label, value: st(k) })) },
        {
          type: 'table', id: 'roles', title: 'الأدوار الممنوحة',
          columns: [{ key: 'role', label: 'الدور' }, { key: 'count', label: 'العدد', num: true }],
          rows: roles.map((r) => ({ role: ROLE_LABELS[r.role as Role] ?? r.role, count: r._count._all })).sort((a, b) => b.count - a.count), empty: 'لا أدوار.',
        },
      ],
    };
  }

  // ───────────── الأمان والتدقيق ─────────────

  private async auditReport(p: Period): Promise<Body> {
    const [chain, days, prev, actions, actors, recent, logins] = await Promise.all([
      this.audit.verify(),
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char((occurred_at AT TIME ZONE 'Asia/Baghdad')::date, 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM audit_log WHERE occurred_at >= ${p.a} AND occurred_at < ${p.b} GROUP BY 1`,
      this.prisma.auditLog.count({ where: { occurredAt: { gte: startOf(p.prev.from), lt: p.a } } }),
      this.prisma.auditLog.groupBy({ by: ['action'], where: { occurredAt: { gte: p.a, lt: p.b } }, _count: { _all: true }, orderBy: { _count: { action: 'desc' } }, take: 25 }),
      this.prisma.auditLog.groupBy({ by: ['actorUserId'], where: { occurredAt: { gte: p.a, lt: p.b }, actorUserId: { not: null } }, _count: { _all: true }, orderBy: { _count: { actorUserId: 'desc' } }, take: 15 }),
      this.prisma.auditLog.findMany({
        where: { occurredAt: { gte: p.a, lt: p.b }, action: { in: ['auth.admin_login_failed', 'auth.refresh_reuse', 'role.grant', 'role.revoke', 'user.delete', 'tournament.fees_enable', 'tournament.fees_disable', 'draw.run', 'tournament.redraw'] } },
        orderBy: { seq: 'desc' }, take: 50, select: { seq: true, occurredAt: true, actorUserId: true, action: true, entity: true, entityId: true },
      }),
      this.prisma.auditLog.groupBy({ by: ['action'], where: { occurredAt: { gte: p.a, lt: p.b }, action: { in: ['auth.admin_login', 'auth.admin_login_failed', 'auth.refresh_reuse'] } }, _count: { _all: true } }),
    ]);
    const userIds = uniq([...actors.map((a) => a.actorUserId!), ...recent.filter((r) => r.actorUserId).map((r) => r.actorUserId!)]);
    const names = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } });
    const nameOf = (id: number | null) => (id === null ? 'النظام' : names.find((x) => x.id === id)?.fullName ?? `#${id}`);
    const total = days.reduce((s, r) => s + r.n, 0);
    const lg = (a: string) => logins.find((x) => x.action === a)?._count._all ?? 0;

    const insights: string[] = [];
    insights.push(chain.ok ? `سلسلة سجل التدقيق سليمة: فُحص ${iqd.format(chain.checked)} قيداً ولم يُكتشف تعديل أو حذف.` : `⚠️ سلسلة سجل التدقيق مكسورة عند القيد ${chain.brokenSeq} (${chain.reason ?? 'سبب غير معروف'}) — راجع فوراً.`);
    insights.push(`${iqd.format(total)} عملية مسجّلة في الفترة من ${actors.length} منفّذاً.`);
    if (lg('auth.admin_login_failed')) insights.push(`${lg('auth.admin_login_failed')} محاولة دخول إدارة فاشلة.`);
    if (lg('auth.refresh_reuse')) insights.push(`⚠️ ${lg('auth.refresh_reuse')} حالة إعادة استخدام رمز جلسة — أُلغيت جلسات أصحابها تلقائياً.`);

    return {
      scopeLabel: 'كل المنصة', compare: true,
      kpis: [
        { label: 'سلامة السلسلة', value: chain.ok ? 'سليمة ✓' : 'مكسورة', sub: `${iqd.format(chain.checked)} قيداً`, icon: 'shield', tone: chain.ok ? 'info' : 'danger' },
        { label: 'عمليات الفترة', value: iqd.format(total), delta: delta(total, prev), icon: 'audit' },
        { label: 'دخول الإدارة', value: lg('auth.admin_login'), icon: 'user' },
        { label: 'دخول فاشل', value: lg('auth.admin_login_failed'), icon: 'close', tone: lg('auth.admin_login_failed') ? 'danger' : undefined },
        { label: 'رموز جلسة مشبوهة', value: lg('auth.refresh_reuse'), icon: 'flag', tone: lg('auth.refresh_reuse') ? 'danger' : undefined },
      ],
      insights,
      sections: [
        { type: 'series', id: 'per-day', title: 'العمليات يوماً بيوم', label: 'عمليات', points: dailySeries(p.from, p.to, days) },
        {
          type: 'table', id: 'actions', title: 'العمليات حسب النوع',
          columns: [{ key: 'label', label: 'العملية' }, { key: 'action', label: 'الرمز' }, { key: 'count', label: 'العدد', num: true }, { key: 'share', label: 'الحصة', num: true, unit: '%' }],
          rows: actions.map((a) => ({ label: ACTION_LABELS[a.action] ?? a.action, action: a.action, count: a._count._all, share: pct(a._count._all, total) })), empty: 'لا عمليات.',
        },
        {
          type: 'table', id: 'actors', title: 'أكثر المنفّذين',
          columns: [{ key: 'name', label: 'المستخدم' }, { key: 'count', label: 'العمليات', num: true }],
          rows: actors.map((a) => ({ name: nameOf(a.actorUserId), count: a._count._all })), empty: 'لا منفّذين.',
        },
        {
          type: 'table', id: 'sensitive', title: 'العمليات الحساسة', note: 'الأدوار، حذف الحسابات، الرسوم، القرعات، ومحاولات الدخول الفاشلة.',
          columns: [{ key: 'seq', label: 'القيد', num: true }, { key: 'when', label: 'الوقت' }, { key: 'by', label: 'المنفّذ' }, { key: 'action', label: 'العملية' }, { key: 'entity', label: 'العنصر' }],
          rows: recent.map((r) => ({ seq: n(r.seq), when: at(r.occurredAt), by: nameOf(r.actorUserId), action: ACTION_LABELS[r.action] ?? r.action, entity: `${r.entity}${r.entityId ? ` #${r.entityId}` : ''}` })),
          empty: 'لا عمليات حساسة في الفترة.',
        },
      ],
    };
  }

  private async tName(id: number) {
    return (await this.prisma.tournament.findUnique({ where: { id }, select: { nameAr: true } }))?.nameAr ?? `#${id}`;
  }
}

interface Period { from: string; to: string; a: Date; b: Date; prev: { from: string; to: string } }
interface Body { scopeLabel: string; compare: boolean; kpis: KpiItem[]; insights: string[]; sections: Section[] }

/** ترتيب البطولات في الاختيار: الجارية أولاً ثم المنتهية ثم التسجيل */
const STATUS_RANK: Record<string, number> = { running: 0, finished: 1, registration: 2, draft: 3, cancelled: 4 };
const REG_LABELS: Record<string, string> = { pending: 'قيد المراجعة', approved: 'معتمد', rejected: 'مرفوض', withdrawn: 'منسحب' };
const DISPUTE_STATUS: Record<string, string> = { open: 'مفتوح', upheld: 'مقبول', rejected: 'مرفوض' };
const DRAW_STATUS: Record<string, string> = { draft: 'مسودة', open: 'جارية', paused: 'متوقفة', drawn: 'سُحبت', cancelled: 'ملغاة' };
const GOAL_LABELS: Record<string, string> = { entries: 'عدد المشتركين', impressions: 'ظهور الشرائح', clicks: 'نقرات الشرائح' };

@Controller()
@UseGuards(AuthGuard)
export class ReportsController {
  constructor(private readonly svc: ReportsService) {}

  /** GET /reports — التقارير المتاحة لأدواري وخيارات النطاق */
  @Get('reports')
  catalog(@Req() req: AuthedRequest) {
    return this.svc.catalog(req.auth);
  }

  /** GET /reports/:kind?from&to&tournamentId&teamId&sponsorId */
  @Get('reports/:kind')
  async report(@Req() req: AuthedRequest, @Param('kind') kind: string, @Query() q: ReportQuery) {
    const { scopeId: _s, ...doc } = await this.svc.build(req.auth, kind, q ?? {});
    return doc;
  }

  /** GET /reports/:kind/csv — التقرير نفسه بملف يفتح في Excel */
  @Get('reports/:kind/csv')
  async csv(@Req() req: AuthedRequest, @Param('kind') kind: string, @Query() q: ReportQuery, @Res() res: Response) {
    const { scopeId, ...doc } = await this.svc.build(req.auth, kind, q ?? {}, 'report.export');
    res.set({
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${reportFilename(doc, scopeId)}"`,
      'cache-control': 'private, no-store',
    }).send(docToCsv(doc));
  }
}
