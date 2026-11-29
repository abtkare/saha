import { Body, Controller, Delete, Get, Header, HttpCode, Injectable, OnApplicationBootstrap, OnModuleDestroy, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  DRAW_GOAL_METRICS, DRAW_GOAL_METRIC_LABELS, DRAW_MAX_PRIZES, DRAW_STATE_LABELS, PHONE_OPERATORS, PHONE_OPERATOR_LABELS,
  drawPrizeLabel, drawTier, formatIqd, maskPhone, phoneOperator, type DrawGoalMetric, type PhoneOperator,
} from '@saha/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/arabic-error.filter';
import { idParam, int, nullableStr, oneOf, str } from '../common/validate';
import { AuthGuard, assertActive, assertCan } from '../auth/auth.guard';
import { clientIp, type AuthContext, type AuthedRequest } from '../auth/auth.types';
import { NotificationsService } from '../notifications/notifications';
import { drawState, dueToDraw, entriesHash, goalProgress, pickWinners } from './draw-logic';

/**
 * قرعة المشجعين (الجلسة 20).
 * - الإدارة (المدير العام أو مدير الرعاة بدخول TOTP — `sponsors.manage`) تنشئ القرعة بجوائز حتى 10 يقدّمها الرعاة،
 *   وتحدد موعد السحب مسبقاً وأهداف الرعاة، وتشغّلها وتوقفها، وتجعلها حصرية لشبكات هاتف محددة (شرط ثانوي اختياري).
 * - الجمهور يشترك بحسابه (رقم الهاتف). القرعة تُسحب تلقائياً عند حلول موعدها بشرط تحقق كل الأهداف؛
 *   وإن لم تتحقق تبقى «بانتظار أهداف الرعاة» وتُسحب فور تحققها.
 * - السحب قابل للتحقق (البذرة وبصمة المشتركين تُكشف بعده)، ونتيجته مجمّدة في القاعدة (Triggers في 0013).
 */
type B = Record<string, unknown>;
type Ctx = { auth: AuthContext; ip: string };

const NOT_FOUND = () => new AppError(404, 'DRAW_NOT_FOUND', 'القرعة غير موجودة.');
/** القرعة المسحوبة تبقى ظاهرة للجمهور 30 يوماً */
const SHOW_DRAWN_DAYS = 30;

const SPONSOR = { select: { id: true, nameAr: true, logoUrl: true } } as const;
const SELECT = {
  id: true, titleAr: true, descriptionAr: true, status: true, drawAt: true, operatorOnly: true, operators: true,
  openedAt: true, drawnAt: true, seed: true, entriesHash: true, entriesCount: true, createdAt: true, updatedAt: true,
  prizes: { orderBy: { rank: 'asc' }, select: { id: true, rank: true, titleAr: true, amountIqd: true, winnerEntryId: true, winnerName: true, winnerPhone: true, deliveredAt: true, sponsor: SPONSOR } },
  goals: { orderBy: { id: 'asc' }, select: { id: true, metric: true, target: true, sponsorId: true, sponsor: SPONSOR } },
  _count: { select: { entries: true } },
} satisfies Prisma.FanDrawSelect;
type Row = Prisma.FanDrawGetPayload<{ select: typeof SELECT }>;

interface PrizeIn { titleAr: string; amountIqd: number; sponsorId: number | null }
interface GoalIn { sponsorId: number | null; metric: DrawGoalMetric; target: number }

const opsText = (ops: readonly string[]) => ops.map((o) => PHONE_OPERATOR_LABELS[o as PhoneOperator] ?? o).join(' و');

@Injectable()
export class DrawsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────────── التقدّم نحو الأهداف ─────────────

  /** ظهور ونقرات شرائح كل راعٍ منذ بدء القرعة (المفتاح null = كل الشرائح) */
  private async slideCounts(since: Date | null) {
    const from = since ?? new Date();
    const rows = await this.prisma.$queryRaw<{ sponsor_id: number | null; type: string; n: bigint }[]>`
      SELECT s.sponsor_id, e.type::text AS type, count(*)::bigint AS n
      FROM slide_events e JOIN hero_slides s ON s.id = e.slide_id
      WHERE e.created_at >= ${from}
      GROUP BY s.sponsor_id, e.type`;
    const map = new Map<number | null, { impressions: number; clicks: number }>();
    const add = (k: number | null, type: string, n: number) => {
      const v = map.get(k) ?? { impressions: 0, clicks: 0 };
      if (type === 'impression') v.impressions += n; else if (type === 'click') v.clicks += n;
      map.set(k, v);
    };
    for (const r of rows) {
      if (r.sponsor_id != null) add(r.sponsor_id, r.type, Number(r.n));
      add(null, r.type, Number(r.n));
    }
    return map;
  }

  private async progress(d: Row) {
    const entries = d.status === 'drawn' ? d.entriesCount : d._count.entries;
    const needsSlides = d.goals.some((g) => g.metric !== 'entries');
    const slides = needsSlides ? await this.slideCounts(d.openedAt) : new Map();
    const p = goalProgress(d.goals.map((g) => ({ id: g.id, metric: g.metric, target: g.target, sponsorId: g.sponsorId })), { entries, slides });
    return { entries, ...p };
  }

  /** الشكل العام: الفائز باسمه ورقم مخفي، والبذرة بعد السحب فقط */
  private async view(d: Row, admin = false) {
    const p = await this.progress(d);
    const state = drawState(d.status, d.drawAt, p.met, new Date());
    const sponsors = new Map<number, { id: number; nameAr: string; logoUrl: string | null }>();
    for (const x of [...d.prizes, ...d.goals]) if (x.sponsor) sponsors.set(x.sponsor.id, x.sponsor);
    return {
      id: d.id, titleAr: d.titleAr, descriptionAr: d.descriptionAr, status: d.status, state, stateLabel: DRAW_STATE_LABELS[state],
      drawAt: d.drawAt, drawnAt: d.drawnAt, entriesCount: p.entries,
      operatorOnly: d.operatorOnly, operators: d.operators,
      operatorsText: d.operatorOnly ? `حصرياً لمشتركي ${opsText(d.operators)}` : null,
      totalIqd: d.prizes.reduce((s, x) => s + x.amountIqd, 0),
      prizes: d.prizes.map((x) => ({
        id: x.id, rank: x.rank, label: drawPrizeLabel(x.rank), tier: drawTier(x.rank), titleAr: x.titleAr, amountIqd: x.amountIqd, sponsor: x.sponsor,
        winner: x.winnerName ? { name: x.winnerName, phone: maskPhone(x.winnerPhone), ...(admin ? { fullPhone: x.winnerPhone, deliveredAt: x.deliveredAt } : {}) } : null,
      })),
      goals: p.goals.map((g) => {
        const src = d.goals.find((x) => x.id === g.id);
        return { ...g, label: DRAW_GOAL_METRIC_LABELS[g.metric], sponsor: src?.sponsor ?? null };
      }),
      goalsMet: p.met,
      sponsors: [...sponsors.values()],
      proof: d.status === 'drawn' ? { seed: d.seed, entriesHash: d.entriesHash, entriesCount: d.entriesCount, method: 'sha256(البذرة:رقم الاشتراك) تصاعدياً — الأول للجائزة الكبرى' } : null,
      ...(admin ? { openedAt: d.openedAt, createdAt: d.createdAt, updatedAt: d.updatedAt } : {}),
    };
  }

  private visibleWhere(): Prisma.FanDrawWhereInput {
    return { OR: [{ status: { in: ['open', 'paused'] } }, { status: 'drawn', drawnAt: { gte: new Date(Date.now() - SHOW_DRAWN_DAYS * 86400_000) } }] };
  }

  // ───────────── العامة ─────────────

  /** GET /draws — القرعات الظاهرة: الجارية والمتوقفة (الأقرب موعداً أولاً) ثم المسحوبة خلال 30 يوماً */
  async list() {
    const rows = await this.prisma.fanDraw.findMany({ where: this.visibleWhere(), select: SELECT, take: 10, orderBy: { drawAt: 'asc' } });
    const live = rows.filter((d) => d.status !== 'drawn');
    const done = rows.filter((d) => d.status === 'drawn').sort((a, b) => (b.drawnAt?.getTime() ?? 0) - (a.drawnAt?.getTime() ?? 0));
    return { draws: await Promise.all([...live, ...done].map((d) => this.view(d))) };
  }

  /** GET /draws/:id */
  async get(id: number) {
    const d = await this.prisma.fanDraw.findFirst({ where: { id, status: { in: ['open', 'paused', 'drawn'] } }, select: SELECT });
    if (!d) throw NOT_FOUND();
    return this.view(d);
  }

  /** GET /me/draws/:id — هل اشتركت؟ هل يحق لي؟ هل فزت؟ */
  async myStatus(id: number, auth: AuthContext) {
    const d = await this.prisma.fanDraw.findFirst({ where: { id, status: { in: ['open', 'paused', 'drawn'] } }, select: { id: true, status: true, operatorOnly: true, operators: true } });
    if (!d) throw NOT_FOUND();
    const [user, entry] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: auth.userId }, select: { phone: true } }),
      this.prisma.fanDrawEntry.findUnique({ where: { drawId_userId: { drawId: id, userId: auth.userId } }, select: { id: true, createdAt: true, prize: { select: { rank: true, titleAr: true, amountIqd: true } } } }),
    ]);
    const reason = this.ineligible(d, user?.phone ?? null, auth);
    return {
      entered: !!entry, enteredAt: entry?.createdAt ?? null,
      eligible: !reason, reason,
      operator: phoneOperator(user?.phone),
      won: entry?.prize ? { rank: entry.prize.rank, label: drawPrizeLabel(entry.prize.rank), titleAr: entry.prize.titleAr, amountIqd: entry.prize.amountIqd } : null,
    };
  }

  private ineligible(d: { status: string; operatorOnly: boolean; operators: string[] }, phone: string | null, auth: AuthContext): string | null {
    if (auth.status !== 'active') return 'حسابك بانتظار موافقة ولي أمرك.';
    if (!phone) return 'الاشتراك في القرعة برقم الهاتف. ادخل برقم هاتفك.';
    if (d.operatorOnly && !d.operators.includes(phoneOperator(phone) ?? '')) return `هذه القرعة حصرية لمشتركي ${opsText(d.operators)}.`;
    if (d.status === 'paused') return 'القرعة متوقفة مؤقتاً. حاول لاحقاً.';
    if (d.status !== 'open') return 'انتهى الاشتراك في هذه القرعة.';
    return null;
  }

  /** POST /me/draws/:id/enter — الاشتراك (مرة واحدة؛ التكرار يعيد الاشتراك نفسه) */
  async enter(id: number, { auth, ip }: Ctx) {
    assertActive(auth);
    const user = await this.prisma.user.findUnique({ where: { id: auth.userId }, select: { phone: true } });
    return this.prisma.$transaction(async (tx) => {
      // قفل مشترك: لا يتداخل الاشتراك مع لحظة السحب
      const lock = await tx.$queryRaw<{ status: string; operator_only: boolean; operators: string[] | null }[]>`
        SELECT status::text AS status, operator_only, operators FROM fan_draws WHERE id = ${id} FOR SHARE`;
      const d = lock[0];
      if (!d || !['open', 'paused', 'drawn'].includes(d.status)) throw NOT_FOUND();
      const existing = await tx.fanDrawEntry.findUnique({ where: { drawId_userId: { drawId: id, userId: auth.userId } }, select: { id: true, createdAt: true } });
      if (existing) return { entered: true, entryId: existing.id, enteredAt: existing.createdAt, already: true };
      const reason = this.ineligible({ status: d.status, operatorOnly: d.operator_only, operators: d.operators ?? [] }, user?.phone ?? null, auth);
      if (reason) {
        // الرمز بنفس ترتيب فحص ineligible
        const opMiss = d.operator_only && !(d.operators ?? []).includes(phoneOperator(user?.phone) ?? '');
        const code = !user?.phone ? 'PHONE_REQUIRED' : opMiss ? 'DRAW_OPERATOR_ONLY' : d.status === 'paused' ? 'DRAW_PAUSED' : 'DRAW_CLOSED';
        throw new AppError(code === 'DRAW_OPERATOR_ONLY' || code === 'PHONE_REQUIRED' ? 403 : 409, code, reason);
      }
      const operator = phoneOperator(user?.phone);
      const e = await tx.fanDrawEntry.create({ data: { drawId: id, userId: auth.userId, operator }, select: { id: true, createdAt: true } });
      await this.audit.record({ actorUserId: auth.userId, action: 'draw.enter', entity: 'fan_draw', entityId: id, payload: { entryId: e.id, operator }, ip }, tx);
      return { entered: true, entryId: e.id, enteredAt: e.createdAt, already: false };
    });
  }

  // ───────────── الإدارة ─────────────

  private can(auth: AuthContext) {
    assertCan(auth, 'sponsors.manage');
  }

  private async load(id: number) {
    const d = await this.prisma.fanDraw.findUnique({ where: { id }, select: SELECT });
    if (!d) throw NOT_FOUND();
    return d;
  }

  /** GET /admin/draws */
  async adminList(auth: AuthContext) {
    this.can(auth);
    const rows = await this.prisma.fanDraw.findMany({ select: SELECT, orderBy: [{ drawAt: 'desc' }], take: 100 });
    const order = ['open', 'paused', 'draft', 'drawn', 'cancelled'];
    rows.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
    return Promise.all(rows.map((d) => this.view(d, true)));
  }

  /** GET /admin/draws/:id — مع آخر 30 مشتركاً */
  async adminGet(id: number, auth: AuthContext) {
    this.can(auth);
    const d = await this.load(id);
    const recent = await this.prisma.fanDrawEntry.findMany({ where: { drawId: id }, orderBy: { id: 'desc' }, take: 30, select: { id: true, operator: true, createdAt: true, user: { select: { fullName: true, phone: true } } } });
    const byOperator = await this.prisma.fanDrawEntry.groupBy({ by: ['operator'], where: { drawId: id }, _count: { _all: true } });
    return {
      ...(await this.view(d, true)),
      recentEntries: recent.map((e) => ({ id: e.id, name: e.user.fullName, phone: e.user.phone, operator: e.operator, createdAt: e.createdAt })),
      byOperator: byOperator.map((x) => ({ operator: x.operator, count: x._count._all })),
    };
  }

  private drawAtOf(body: B, required: boolean) {
    const v = str(body, 'drawAt', { optional: !required, label: 'موعد السحب' });
    if (v === undefined) return undefined;
    const t = new Date(v);
    if (Number.isNaN(t.getTime())) throw new AppError(400, 'VALIDATION_ERROR', 'موعد السحب غير صحيح.');
    if (t.getTime() < Date.now() + 60_000) throw new AppError(400, 'DRAW_AT_PAST', 'موعد السحب يجب أن يكون في المستقبل.');
    if (t.getTime() > Date.now() + 366 * 86400_000) throw new AppError(400, 'VALIDATION_ERROR', 'موعد السحب بعيد جداً (سنة كحد أقصى).');
    return t;
  }

  private async sponsorIds(ids: (number | null)[]) {
    const want = [...new Set(ids.filter((x): x is number => x != null))];
    if (!want.length) return;
    const n = await this.prisma.sponsor.count({ where: { id: { in: want } } });
    if (n !== want.length) throw new AppError(400, 'SPONSOR_NOT_FOUND', 'أحد الرعاة المختارين غير موجود.');
  }

  private prizesOf(body: B): PrizeIn[] | undefined {
    const v = body.prizes;
    if (v === undefined) return undefined;
    if (!Array.isArray(v) || v.length < 1 || v.length > DRAW_MAX_PRIZES) throw new AppError(400, 'VALIDATION_ERROR', `الجوائز من 1 إلى ${DRAW_MAX_PRIZES}.`);
    return v.map((x, i) => {
      const b = (x ?? {}) as B;
      const label = drawPrizeLabel(i + 1);
      const sponsorId = b.sponsorId == null || b.sponsorId === '' ? null : int(b, 'sponsorId', { min: 1, label: `راعي ${label}` })!;
      return { titleAr: str(b, 'titleAr', { min: 2, max: 80, label: `اسم ${label}` })!, amountIqd: int(b, 'amountIqd', { min: 0, max: 2_000_000_000, optional: true, label: `قيمة ${label}` }) ?? 0, sponsorId };
    });
  }

  private goalsOf(body: B): GoalIn[] | undefined {
    const v = body.goals;
    if (v === undefined) return undefined;
    if (!Array.isArray(v) || v.length > 10) throw new AppError(400, 'VALIDATION_ERROR', 'الأهداف 10 كحد أقصى.');
    return v.map((x) => {
      const b = (x ?? {}) as B;
      const metric = oneOf(b, 'metric', DRAW_GOAL_METRICS, { label: 'نوع الهدف' })!;
      const sponsorId = b.sponsorId == null || b.sponsorId === '' ? null : int(b, 'sponsorId', { min: 1, label: 'راعي الهدف' })!;
      if (metric !== 'entries' && sponsorId == null) throw new AppError(400, 'VALIDATION_ERROR', 'هدف الظهور أو النقرات يحتاج راعياً.');
      return { sponsorId, metric, target: int(b, 'target', { min: 1, max: 1_000_000_000, label: 'قيمة الهدف' })! };
    });
  }

  private operatorsOf(body: B, current?: { operatorOnly: boolean; operators: string[] }) {
    const operatorOnly = body.operatorOnly === undefined ? current?.operatorOnly ?? false : body.operatorOnly === true;
    let operators = current?.operators ?? [];
    if (body.operators !== undefined) {
      if (!Array.isArray(body.operators) || body.operators.some((o) => !(PHONE_OPERATORS as readonly unknown[]).includes(o))) throw new AppError(400, 'VALIDATION_ERROR', 'شبكة هاتف غير معروفة.');
      operators = [...new Set(body.operators as string[])];
    }
    if (operatorOnly && !operators.length) throw new AppError(400, 'DRAW_OPERATORS_REQUIRED', 'اختر شبكة واحدة على الأقل للقرعة الحصرية.');
    return { operatorOnly, operators };
  }

  /** POST /admin/draws — قرعة جديدة (مسودة) */
  async create(body: B, { auth, ip }: Ctx) {
    this.can(auth);
    const titleAr = str(body, 'titleAr', { min: 3, max: 80, label: 'اسم القرعة' })!;
    const descriptionAr = str(body, 'descriptionAr', { max: 500, optional: true, label: 'الوصف' }) ?? null;
    const drawAt = this.drawAtOf(body, true)!;
    const prizes = this.prizesOf(body);
    if (!prizes) throw new AppError(400, 'VALIDATION_ERROR', 'أضف جائزة واحدة على الأقل.');
    const goals = this.goalsOf(body) ?? [];
    const ops = this.operatorsOf(body);
    await this.sponsorIds([...prizes.map((p) => p.sponsorId), ...goals.map((g) => g.sponsorId)]);
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.fanDraw.create({
        data: {
          titleAr, descriptionAr, drawAt, ...ops, createdById: auth.userId, updatedById: auth.userId,
          prizes: { create: prizes.map((p, i) => ({ rank: i + 1, ...p })) },
          goals: { create: goals },
        },
        select: { id: true },
      });
      await this.audit.record({ actorUserId: auth.userId, action: 'draw.create', entity: 'fan_draw', entityId: d.id, payload: { titleAr, drawAt: drawAt.toISOString(), prizes: prizes.length, goals: goals.length, ...ops }, ip }, tx);
      return d;
    }).then(async (d) => this.view(await this.load(d.id), true));
  }

  /** PATCH /admin/draws/:id — قبل السحب فقط؛ الجوائز والأهداف تُستبدل كاملة إن أُرسلت */
  async update(id: number, body: B, { auth, ip }: Ctx) {
    this.can(auth);
    const d = await this.load(id);
    if (d.status === 'drawn') throw new AppError(409, 'DRAW_DONE', 'سُحبت القرعة، ونتيجتها لا تُعدَّل.');
    if (d.status === 'cancelled') throw new AppError(409, 'DRAW_CANCELLED', 'القرعة ملغاة.');
    const titleAr = str(body, 'titleAr', { min: 3, max: 80, optional: true, label: 'اسم القرعة' });
    const descriptionAr = body.descriptionAr === undefined ? undefined : body.descriptionAr === '' ? null : nullableStr(body, 'descriptionAr', { max: 500, label: 'الوصف' });
    const drawAt = this.drawAtOf(body, false);
    const prizes = this.prizesOf(body);
    const goals = this.goalsOf(body);
    const ops = body.operatorOnly !== undefined || body.operators !== undefined ? this.operatorsOf(body, d) : undefined;
    await this.sponsorIds([...(prizes ?? []).map((p) => p.sponsorId), ...(goals ?? []).map((g) => g.sponsorId)]);
    await this.prisma.$transaction(async (tx) => {
      await tx.fanDraw.update({ where: { id }, data: { ...(titleAr ? { titleAr } : {}), ...(descriptionAr !== undefined ? { descriptionAr } : {}), ...(drawAt ? { drawAt } : {}), ...(ops ?? {}), updatedById: auth.userId } });
      if (prizes) {
        await tx.fanDrawPrize.deleteMany({ where: { drawId: id } });
        await tx.fanDrawPrize.createMany({ data: prizes.map((p, i) => ({ drawId: id, rank: i + 1, ...p })) });
      }
      if (goals) {
        await tx.fanDrawGoal.deleteMany({ where: { drawId: id } });
        if (goals.length) await tx.fanDrawGoal.createMany({ data: goals.map((g) => ({ drawId: id, ...g })) });
      }
      await this.audit.record({
        actorUserId: auth.userId, action: 'draw.update', entity: 'fan_draw', entityId: id,
        payload: { titleAr: titleAr ?? null, drawAt: drawAt?.toISOString() ?? null, prizes: prizes?.map((p) => [p.titleAr, p.amountIqd, p.sponsorId]) ?? null, goals: goals?.map((g) => [g.metric, g.target, g.sponsorId]) ?? null, ops: ops ?? null } as Prisma.InputJsonValue, ip,
      }, tx);
    });
    return this.view(await this.load(id), true);
  }

  /** POST /admin/draws/:id/status {status: open|paused|cancelled} — تشغيل وإيقاف وإلغاء */
  async setStatus(id: number, body: B, { auth, ip }: Ctx) {
    this.can(auth);
    const next = oneOf(body, 'status', ['open', 'paused', 'cancelled', 'draft'] as const, { label: 'الحالة' })!;
    const d = await this.load(id);
    const allowed: Record<string, string[]> = { draft: ['open', 'cancelled'], open: ['paused', 'cancelled'], paused: ['open', 'cancelled', 'draft'], drawn: [], cancelled: ['draft'] };
    if (!allowed[d.status]?.includes(next)) throw new AppError(409, 'DRAW_BAD_TRANSITION', d.status === 'drawn' ? 'سُحبت القرعة ولا تتغير حالتها.' : 'لا يمكن نقل القرعة إلى هذه الحالة.');
    if (next === 'open') {
      if (!d.prizes.length) throw new AppError(409, 'DRAW_NO_PRIZES', 'أضف جائزة واحدة على الأقل قبل التشغيل.');
      if (d.drawAt.getTime() < Date.now() + 60_000 && d.status === 'draft') throw new AppError(409, 'DRAW_AT_PAST', 'موعد السحب مضى. عدّل الموعد ثم شغّل القرعة.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.fanDraw.update({ where: { id }, data: { status: next, updatedById: auth.userId, ...(next === 'open' && !d.openedAt ? { openedAt: new Date() } : {}) } });
      await this.audit.record({ actorUserId: auth.userId, action: `draw.${next === 'open' ? (d.status === 'paused' ? 'resume' : 'open') : next === 'paused' ? 'pause' : next === 'cancelled' ? 'cancel' : 'draft'}`, entity: 'fan_draw', entityId: id, payload: { from: d.status, to: next }, ip }, tx);
    });
    return this.view(await this.load(id), true);
  }

  /** DELETE /admin/draws/:id — المسودة أو الملغاة فقط */
  async remove(id: number, { auth, ip }: Ctx) {
    this.can(auth);
    const d = await this.load(id);
    if (!['draft', 'cancelled'].includes(d.status)) throw new AppError(409, 'DRAW_DELETE_LIVE', 'أوقف القرعة أو ألغها أولاً. المسحوبة لا تُحذف.');
    await this.prisma.$transaction(async (tx) => {
      await tx.fanDraw.delete({ where: { id } });
      await this.audit.record({ actorUserId: auth.userId, action: 'draw.delete', entity: 'fan_draw', entityId: id, payload: { titleAr: d.titleAr, entries: d._count.entries }, ip }, tx);
    });
    return { deleted: true };
  }

  /** POST /admin/draws/prizes/:id/deliver {delivered} — تسجيل تسليم الجائزة للفائز */
  async deliver(prizeId: number, body: B, { auth, ip }: Ctx) {
    this.can(auth);
    const delivered = body.delivered !== false;
    const p = await this.prisma.fanDrawPrize.findUnique({ where: { id: prizeId }, select: { id: true, drawId: true, winnerName: true } });
    if (!p) throw new AppError(404, 'PRIZE_NOT_FOUND', 'الجائزة غير موجودة.');
    if (!p.winnerName) throw new AppError(409, 'DRAW_NO_WINNER', 'لا فائز لهذه الجائزة بعد.');
    await this.prisma.$transaction(async (tx) => {
      await tx.fanDrawPrize.update({ where: { id: prizeId }, data: { deliveredAt: delivered ? new Date() : null } });
      await this.audit.record({ actorUserId: auth.userId, action: delivered ? 'draw.prize_deliver' : 'draw.prize_undeliver', entity: 'fan_draw', entityId: p.drawId, payload: { prizeId }, ip }, tx);
    });
    return this.view(await this.load(p.drawId), true);
  }

  /** POST /admin/draws/:id/run — «اسحب الآن» (يقدّم الموعد): بشرط أن تكون جارية وأهدافها متحققة */
  async runNow(id: number, { auth, ip }: Ctx) {
    this.can(auth);
    const d = await this.load(id);
    if (d.status !== 'open') throw new AppError(409, 'DRAW_NOT_OPEN', 'شغّل القرعة أولاً.');
    const p = await this.progress(d);
    if (!p.met) throw new AppError(409, 'DRAW_GOALS_NOT_MET', 'لم تتحقق أهداف الرعاة بعد، فلا تُجرى القرعة.');
    if (!p.entries) throw new AppError(409, 'DRAW_NO_ENTRIES', 'لا مشتركين في القرعة بعد.');
    const r = await this.run(id, { actorUserId: auth.userId, ip, manual: true });
    if (!r) throw new AppError(409, 'DRAW_DONE', 'سُحبت القرعة للتو.');
    return this.view(await this.load(id), true);
  }

  /**
   * السحب نفسه داخل معاملة بقفل على القرعة: يُنفَّذ مرة واحدة فقط حتى لو تزامن مع المهمة الخلفية.
   * يعيد null إن لم تعد القرعة جارية.
   */
  async run(id: number, by: { actorUserId: number | null; ip: string | null; manual: boolean }) {
    const res = await this.prisma.$transaction(async (tx) => {
      const lock = await tx.$queryRaw<{ status: string }[]>`SELECT status::text AS status FROM fan_draws WHERE id = ${id} FOR UPDATE`;
      if (lock[0]?.status !== 'open') return null;
      const [entries, prizes, draw] = await Promise.all([
        tx.fanDrawEntry.findMany({ where: { drawId: id }, select: { id: true, user: { select: { id: true, fullName: true, phone: true } } } }),
        tx.fanDrawPrize.findMany({ where: { drawId: id }, select: { id: true, rank: true, titleAr: true, amountIqd: true } }),
        tx.fanDraw.findUnique({ where: { id }, select: { titleAr: true, drawAt: true } }),
      ]);
      if (!entries.length) return null;
      const seed = randomBytes(32).toString('hex');
      const ids = entries.map((e) => e.id);
      const hash = entriesHash(ids);
      const winners = pickWinners(seed, ids, prizes.map((p) => p.rank));
      const now = new Date();
      await tx.fanDraw.update({
        where: { id },
        data: { status: 'drawn', drawnAt: now, seed, entriesHash: hash, entriesCount: ids.length, ...(by.manual && draw && draw.drawAt > now ? { drawAt: now } : {}) },
      });
      const won: { userId: number; rank: number; titleAr: string; amountIqd: number; entryId: number }[] = [];
      for (const p of prizes) {
        const entryId = winners.get(p.rank);
        if (!entryId) continue;
        const e = entries.find((x) => x.id === entryId)!;
        await tx.fanDrawPrize.update({ where: { id: p.id }, data: { winnerEntryId: entryId, winnerName: e.user.fullName, winnerPhone: e.user.phone } });
        won.push({ userId: e.user.id, rank: p.rank, titleAr: p.titleAr, amountIqd: p.amountIqd, entryId });
      }
      await this.audit.record({
        actorUserId: by.actorUserId, action: 'draw.run', entity: 'fan_draw', entityId: id,
        payload: { seed, entriesHash: hash, entriesCount: ids.length, manual: by.manual, winners: won.map((w) => ({ rank: w.rank, entryId: w.entryId })) }, ip: by.ip,
      }, tx);
      for (const w of won) {
        await this.notifications.notify([w.userId], {
          titleAr: w.rank === 1 ? '🏆 مبروك! فزت بالجائزة الكبرى' : `🎉 مبروك! فزت بـ${drawPrizeLabel(w.rank)}`,
          bodyAr: `فزت بـ«${w.titleAr}»${w.amountIqd ? ` (${formatIqd(w.amountIqd)})` : ''} في ${draw?.titleAr ?? 'قرعة المشجعين'}. سنتواصل معك على رقمك لتسليم الجائزة.`,
          data: { type: 'draw', drawId: id },
        }, tx);
      }
      return { winners: won.length, entries: ids.length };
    });
    return res;
  }

  /** المهمة الخلفية: كل قرعة جارية حلّ موعدها وتحققت أهدافها تُسحب */
  async sweep(now = new Date()) {
    const due = await this.prisma.fanDraw.findMany({ where: { status: 'open', drawAt: { lte: now } }, select: SELECT });
    let n = 0;
    for (const d of due) {
      const p = await this.progress(d);
      if (!dueToDraw(d.status, d.drawAt, p.met && p.entries > 0, now)) continue;
      if (await this.run(d.id, { actorUserId: null, ip: null, manual: false })) n++;
    }
    return n;
  }
}

/** يفحص كل DRAW_SWEEP_SECONDS (الافتراضي 30 ثانية) — الحالة في القاعدة، فإعادة التشغيل لا تُضيع شيئاً */
@Injectable()
export class DrawSweeper implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  constructor(private readonly draws: DrawsService) {}

  onApplicationBootstrap() {
    const seconds = Number(process.env.DRAW_SWEEP_SECONDS ?? 30);
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    this.timer = setInterval(() => void this.tick(), seconds * 1000);
    this.timer.unref();
    setTimeout(() => void this.tick(), 3000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const n = await this.draws.sweep();
      if (n) console.log(`قرعة المشجعين: سُحبت ${n} قرعة`);
    } catch (e) {
      console.error('فشل فحص قرعة المشجعين', e);
    } finally {
      this.running = false;
    }
  }
}

@Controller()
export class DrawsPublicController {
  constructor(private readonly svc: DrawsService) {}

  @Get('draws') @Header('cache-control', 'public, max-age=10')
  list() {
    return this.svc.list();
  }

  @Get('draws/:id') @Header('cache-control', 'public, max-age=10')
  get(@Param('id') id: string) {
    return this.svc.get(idParam(id, 'القرعة'));
  }
}

@Controller()
@UseGuards(AuthGuard)
export class DrawsController {
  constructor(private readonly svc: DrawsService) {}

  @Get('me/draws/:id')
  my(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.svc.myStatus(idParam(id, 'القرعة'), req.auth);
  }

  @Post('me/draws/:id/enter') @HttpCode(200)
  enter(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.svc.enter(idParam(id, 'القرعة'), { auth: req.auth, ip: clientIp(req) });
  }

  @Get('admin/draws')
  adminList(@Req() req: AuthedRequest) {
    return this.svc.adminList(req.auth);
  }

  @Get('admin/draws/:id')
  adminGet(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.svc.adminGet(idParam(id, 'القرعة'), req.auth);
  }

  @Post('admin/draws')
  create(@Body() body: B, @Req() req: AuthedRequest) {
    return this.svc.create(body ?? {}, { auth: req.auth, ip: clientIp(req) });
  }

  @Patch('admin/draws/:id')
  update(@Param('id') id: string, @Body() body: B, @Req() req: AuthedRequest) {
    return this.svc.update(idParam(id, 'القرعة'), body ?? {}, { auth: req.auth, ip: clientIp(req) });
  }

  @Post('admin/draws/:id/status') @HttpCode(200)
  status(@Param('id') id: string, @Body() body: B, @Req() req: AuthedRequest) {
    return this.svc.setStatus(idParam(id, 'القرعة'), body ?? {}, { auth: req.auth, ip: clientIp(req) });
  }

  @Post('admin/draws/:id/run') @HttpCode(200)
  run(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.svc.runNow(idParam(id, 'القرعة'), { auth: req.auth, ip: clientIp(req) });
  }

  @Delete('admin/draws/:id') @HttpCode(200)
  remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.svc.remove(idParam(id, 'القرعة'), { auth: req.auth, ip: clientIp(req) });
  }

  @Post('admin/draws/prizes/:id/deliver') @HttpCode(200)
  deliver(@Param('id') id: string, @Body() body: B, @Req() req: AuthedRequest) {
    return this.svc.deliver(idParam(id, 'الجائزة'), body ?? {}, { auth: req.auth, ip: clientIp(req) });
  }
}
