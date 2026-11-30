import { Body, Controller, Delete, Get, Header, HttpCode, Injectable, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/arabic-error.filter';
import { bool, idParam, int, oneOf, str } from '../common/validate';
import { BUBBLE_SCREENS, BUBBLE_SERVER_MAX_PER_DAY, bubbleAudience } from '@saha/shared';
import { RateLimitService } from '../auth/rate-limit.service';
import { AuthService } from '../auth/auth.service';
import { baghdadToday } from '../matches/matches.service';
import { AuthGuard, assertActive, assertCan } from '../auth/auth.guard';
import { clientIp, type AuthContext, type AuthedRequest } from '../auth/auth.types';
import { UploadsService } from '../uploads/uploads';
import { linkUrl } from './common';

/**
 * الراعي الدائم (الجلسة 14): لوحة إعلان ثابتة لا تدور مع الهيرو سلايدر، تظهر دائماً
 * في الرئيسية وصفحة البطولة بالموقع والتطبيق. يديرها مدير الرعاة (أو المدير العام) بدخول TOTP.
 */
type B = Record<string, unknown>;
export interface BannerStats { bubbleViews: number; bubbleReach: number; bubbleClicks: number; bubbleDismiss: number; slideViews: number; slideClicks: number }
const emptyStats = (): BannerStats => ({ bubbleViews: 0, bubbleReach: 0, bubbleClicks: 0, bubbleDismiss: 0, slideViews: 0, slideClicks: 0 });
type Ctx = { auth: AuthContext; ip: string };

const MAX_BANNERS = 10;
const SELECT = {
  id: true, labelAr: true, imageUrl: true, linkUrl: true, isActive: true, sortOrder: true, updatedAt: true,
  sponsor: { select: { id: true, nameAr: true } },
} as const;

@Injectable()
export class BannersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly uploads: UploadsService,
    private readonly rate: RateLimitService,
  ) {}

  /**
   * POST /home/banners/:id/events {placement, type, deviceId, screen?} — قياس الراعي الدائم (الجلسة 24).
   * • الشريحة: ظهور واحد لكل جهاز في اليوم (كبقية الشرائح).
   * • الفقاعة: حتى BUBBLE_SERVER_MAX_PER_DAY ظهوراً لكل جهاز في اليوم لكل الرعاة معاً (الحد نفسه في الجهاز).
   * • النقرة والإغلاق: لا يتجاوز عددهما عدد ظهور الجهاز نفسه في اليوم نفسه (لا نقرة بلا ظهور).
   * • الإدارة والرعاة (staff) لا يُسجَّلون — يرون الفقاعة للتأكد منها فقط، فلا تتضخم أرقام الراعي.
   */
  async event(id: number, body: B, ip: string, auth: AuthContext | null) {
    const placement = oneOf(body, 'placement', ['bubble', 'slide'] as const, { label: 'المكان' })!;
    const type = oneOf(body, 'type', ['impression', 'click', 'dismiss'] as const, { label: 'نوع الحدث' })!;
    if (type === 'dismiss' && placement !== 'bubble') throw new AppError(400, 'VALIDATION_ERROR', 'الإغلاق للفقاعة فقط.');
    const deviceId = str(body, 'deviceId', { min: 8, max: 64, label: 'معرّف الجهاز' })!;
    if (!/^[A-Za-z0-9_-]+$/.test(deviceId)) throw new AppError(400, 'VALIDATION_ERROR', 'معرّف الجهاز غير صحيح.');
    const screen = body.screen === undefined || body.screen === null ? null : oneOf(body, 'screen', BUBBLE_SCREENS, { label: 'الشاشة' })!;
    await this.rate.consume({ key: `banner:ip:${ip}`, max: 600, windowSec: 3600 });
    const live = await this.prisma.sponsorBanner.findFirst({ where: { id, isActive: true }, select: { id: true } });
    if (!live) throw new AppError(404, 'BANNER_NOT_LIVE', 'اللوحة غير معروضة الآن.');
    let isPlayer = false;
    if (auth && !auth.grants.length) isPlayer = !!(await this.prisma.player.findUnique({ where: { userId: auth.userId }, select: { id: true } }));
    const audience = bubbleAudience(auth?.grants.map((g) => g.role), isPlayer);
    if (audience === 'staff') return { counted: false, reason: 'staff' };
    const day = baghdadToday();
    let n: number;
    if (type === 'impression') {
      n = placement === 'slide'
        ? await this.prisma.$executeRaw`
            INSERT INTO banner_events (banner_id, placement, type, device_id, audience, screen, day)
            SELECT ${id}::int, 'slide', 'impression', ${deviceId}::text, ${audience}::text, ${screen}::text, ${day}::date
            WHERE NOT EXISTS (SELECT 1 FROM banner_events WHERE banner_id = ${id} AND placement = 'slide' AND type = 'impression' AND device_id = ${deviceId} AND day = ${day}::date)`
        : await this.prisma.$executeRaw`
            INSERT INTO banner_events (banner_id, placement, type, device_id, audience, screen, day)
            SELECT ${id}::int, 'bubble', 'impression', ${deviceId}::text, ${audience}::text, ${screen}::text, ${day}::date
            WHERE (SELECT count(*) FROM banner_events WHERE placement = 'bubble' AND type = 'impression' AND device_id = ${deviceId} AND day = ${day}::date) < ${BUBBLE_SERVER_MAX_PER_DAY}::int`;
    } else {
      // نقرة أو إغلاق: لكل ظهور واحد منهما فقط
      n = await this.prisma.$executeRaw`
        INSERT INTO banner_events (banner_id, placement, type, device_id, audience, screen, day)
        SELECT ${id}::int, ${placement}::text, ${type}::text, ${deviceId}::text, ${audience}::text, ${screen}::text, ${day}::date
        WHERE (SELECT count(*) FILTER (WHERE type = 'impression') - count(*) FILTER (WHERE type IN ('click', 'dismiss'))
               FROM banner_events WHERE banner_id = ${id} AND placement = ${placement} AND device_id = ${deviceId} AND day = ${day}::date) > 0`;
    }
    return { counted: n > 0 };
  }

  /** إحصاءات كل لوحة لآخر 30 يوماً (للوحة التحكم) */
  async stats(days = 30) {
    const rows = await this.prisma.$queryRaw<{ banner_id: number; placement: string; type: string; n: bigint; devices: bigint }[]>`
      SELECT banner_id, placement, type, count(*) AS n, count(DISTINCT device_id) AS devices
      FROM banner_events WHERE created_at >= now() - make_interval(days => ${days}::int)
      GROUP BY banner_id, placement, type`;
    const out = new Map<number, BannerStats>();
    for (const r of rows) {
      const s = out.get(r.banner_id) ?? emptyStats();
      const v = Number(r.n);
      if (r.placement === 'bubble') {
        if (r.type === 'impression') { s.bubbleViews = v; s.bubbleReach = Number(r.devices); }
        else if (r.type === 'click') s.bubbleClicks = v; else s.bubbleDismiss = v;
      } else if (r.type === 'impression') s.slideViews = v; else if (r.type === 'click') s.slideClicks = v;
      out.set(r.banner_id, s);
    }
    return out;
  }

  /** GET /home/banners — المفعّلة فقط، بالترتيب */
  async active() {
    const banners = await this.prisma.sponsorBanner.findMany({
      where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      select: { id: true, labelAr: true, imageUrl: true, linkUrl: true, sponsor: { select: { id: true, nameAr: true } } },
    });
    return { banners };
  }

  async list(auth: AuthContext) {
    assertCan(auth, 'sponsors.manage');
    const [rows, stats] = await Promise.all([
      this.prisma.sponsorBanner.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: SELECT }),
      this.stats(30),
    ]);
    return rows.map((b) => ({ ...b, stats: stats.get(b.id) ?? emptyStats() }));
  }

  private async fields(body: B, auth: AuthContext, creating: boolean) {
    const data: Prisma.SponsorBannerUncheckedUpdateInput = {};
    const labelAr = str(body, 'labelAr', { optional: !creating, min: 2, max: 60, label: 'الوصف' });
    if (labelAr !== undefined) data.labelAr = labelAr;
    const mediaId = int(body, 'imageMediaId', { optional: !creating, min: 1, label: 'الصورة' });
    if (mediaId !== undefined) data.imageUrl = await this.uploads.publicOwned(mediaId, auth.userId);
    const link = linkUrl(body, 'linkUrl');
    if (link !== undefined) data.linkUrl = link;
    if (body.isActive !== undefined) data.isActive = bool(body, 'isActive', 'الظهور');
    const sortOrder = int(body, 'sortOrder', { optional: true, min: 0, max: 99, label: 'الترتيب' });
    if (sortOrder !== undefined) data.sortOrder = sortOrder;
    if (body.sponsorId === null) data.sponsorId = null;
    else {
      const sponsorId = int(body, 'sponsorId', { optional: true, min: 1, label: 'الراعي' });
      if (sponsorId !== undefined) {
        if (!(await this.prisma.sponsor.findUnique({ where: { id: sponsorId } }))) throw new AppError(404, 'SPONSOR_NOT_FOUND', 'الراعي غير موجود.');
        data.sponsorId = sponsorId;
      }
    }
    return data;
  }

  async create(body: B, { auth, ip }: Ctx) {
    assertActive(auth);
    assertCan(auth, 'sponsors.manage');
    if ((await this.prisma.sponsorBanner.count()) >= MAX_BANNERS) throw new AppError(409, 'BANNER_LIMIT', `الحد الأقصى ${MAX_BANNERS} لوحات. احذف لوحة قديمة أولاً.`);
    const data = await this.fields(body, auth, true);
    return this.prisma.$transaction(async (tx) => {
      const b = await tx.sponsorBanner.create({ data: { ...(data as Prisma.SponsorBannerUncheckedCreateInput), updatedById: auth.userId }, select: SELECT });
      await this.audit.record({ actorUserId: auth.userId, action: 'banner.create', entity: 'sponsor_banner', entityId: b.id, payload: { labelAr: b.labelAr, imageUrl: b.imageUrl }, ip }, tx);
      return b;
    });
  }

  async update(id: number, body: B, { auth, ip }: Ctx) {
    assertActive(auth);
    assertCan(auth, 'sponsors.manage');
    if (!(await this.prisma.sponsorBanner.findUnique({ where: { id } }))) throw new AppError(404, 'BANNER_NOT_FOUND', 'اللوحة غير موجودة.');
    const data = await this.fields(body, auth, false);
    if (!Object.keys(data).length) throw new AppError(400, 'NOTHING_TO_UPDATE', 'لم ترسل أي تعديل.');
    return this.prisma.$transaction(async (tx) => {
      const b = await tx.sponsorBanner.update({ where: { id }, data: { ...data, updatedById: auth.userId }, select: SELECT });
      await this.audit.record({ actorUserId: auth.userId, action: 'banner.update', entity: 'sponsor_banner', entityId: id, payload: { fields: Object.keys(data), imageUrl: data.imageUrl ?? undefined }, ip }, tx);
      return b;
    });
  }

  async remove(id: number, { auth, ip }: Ctx) {
    assertActive(auth);
    assertCan(auth, 'sponsors.manage');
    const cur = await this.prisma.sponsorBanner.findUnique({ where: { id } });
    if (!cur) throw new AppError(404, 'BANNER_NOT_FOUND', 'اللوحة غير موجودة.');
    await this.prisma.$transaction(async (tx) => {
      await tx.sponsorBanner.delete({ where: { id } });
      await this.audit.record({ actorUserId: auth.userId, action: 'banner.delete', entity: 'sponsor_banner', entityId: id, payload: { labelAr: cur.labelAr }, ip }, tx);
    });
    return { id, deleted: true };
  }
}

@Controller()
export class BannersPublicController {
  constructor(private readonly svc: BannersService, private readonly auth: AuthService) {}

  /** قياس الفقاعة والشريحة — الدخول اختياري (يحدد فئة المشاهد) */
  @Post('home/banners/:id/events') @HttpCode(202)
  async event(@Param('id') id: string, @Body() body: B, @Req() req: AuthedRequest) {
    let auth: AuthContext | null = null;
    if (req.headers.authorization) { try { auth = await this.auth.authenticate(req.headers.authorization); } catch { auth = null; } }
    return this.svc.event(idParam(id, 'اللوحة'), body ?? {}, clientIp(req), auth);
  }

  /** GET /home/banners — لوحات الراعي الدائم المفعّلة */
  @Get('home/banners') @Header('cache-control', 'public, max-age=30')
  active() {
    return this.svc.active();
  }
}

@Controller()
@UseGuards(AuthGuard)
export class BannersAdminController {
  constructor(private readonly svc: BannersService) {}

  @Get('admin/banners')
  list(@Req() req: AuthedRequest) {
    return this.svc.list(req.auth);
  }

  @Post('admin/banners')
  create(@Body() body: B, @Req() req: AuthedRequest) {
    return this.svc.create(body ?? {}, { auth: req.auth, ip: clientIp(req) });
  }

  @Patch('admin/banners/:id')
  update(@Param('id') id: string, @Body() body: B, @Req() req: AuthedRequest) {
    return this.svc.update(idParam(id, 'اللوحة'), body ?? {}, { auth: req.auth, ip: clientIp(req) });
  }

  @Delete('admin/banners/:id') @HttpCode(200)
  remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.svc.remove(idParam(id, 'اللوحة'), { auth: req.auth, ip: clientIp(req) });
  }
}
