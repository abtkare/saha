/** ثوابت مشتركة بين الخادم والموقع والتطبيق. القيم تطابق enums في قاعدة البيانات. */

export const TOURNAMENT_KINDS = ['popular_teams', 'influencer_followers', 'facebook_group'] as const;
export type TournamentKind = (typeof TOURNAMENT_KINDS)[number];
export const TOURNAMENT_KIND_LABELS: Record<TournamentKind, string> = {
  popular_teams: 'الفرق الشعبية',
  influencer_followers: 'متابعو المؤثرين',
  facebook_group: 'مجموعات فيسبوك',
};

export const COMMUNITY_KINDS = ['influencer', 'facebook_group'] as const;
export type CommunityKind = (typeof COMMUNITY_KINDS)[number];

/** نوع المجتمع المطلوب لكل نوع بطولة (الفرق الشعبية لا ترتبط بمجتمع). */
export const COMMUNITY_KIND_FOR_TOURNAMENT: Record<TournamentKind, CommunityKind | null> = {
  popular_teams: null,
  influencer_followers: 'influencer',
  facebook_group: 'facebook_group',
};

export const TOURNAMENT_FORMATS = ['league', 'knockout', 'groups_knockout'] as const;
export type TournamentFormat = (typeof TOURNAMENT_FORMATS)[number];
export const TOURNAMENT_FORMAT_LABELS: Record<TournamentFormat, string> = {
  league: 'دوري',
  knockout: 'خروج المغلوب',
  groups_knockout: 'مجموعات ثم خروج المغلوب',
};

export const TOURNAMENT_STATUSES = ['draft', 'registration', 'running', 'finished', 'cancelled'] as const;
export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];
export const TOURNAMENT_STATUS_LABELS: Record<TournamentStatus, string> = {
  draft: 'مسودة',
  registration: 'التسجيل مفتوح',
  running: 'جارية',
  finished: 'منتهية',
  cancelled: 'ملغاة',
};

export const AGE_CATEGORIES = ['open', 'u18', 'u14'] as const;
export type AgeCategory = (typeof AGE_CATEGORIES)[number];
export const AGE_CATEGORY_LABELS: Record<AgeCategory, string> = {
  open: 'مفتوحة',
  u18: 'تحت 18',
  u14: 'تحت 14',
};

export const RESULT_STATUSES = ['scheduled', 'provisional', 'confirmed', 'disputed', 'final'] as const;
export type ResultStatus = (typeof RESULT_STATUSES)[number];
export const RESULT_STATUS_LABELS: Record<ResultStatus, string> = {
  scheduled: 'لم تبدأ',
  provisional: 'مؤقتة',
  confirmed: 'معتمدة',
  disputed: 'متنازع عليها',
  final: 'نهائية',
};

/**
 * انتقالات حالة النتيجة (الجلسة 4):
 * لم تبدأ ← مؤقتة (الحكم يدخلها مع صورة الورقة)
 * مؤقتة ← مؤقتة (تصحيح الحكم يصفّر التأكيدات) | معتمدة (تأكيد الفريقين) | متنازع عليها (اعتراض) | نهائية (انتهاء المهلة بلا اعتراض)
 * معتمدة ← نهائية (انتهاء المهلة)
 * متنازع عليها ← نهائية (قرار اللجنة: رفض أو تصحيح) | لم تبدأ (قرار اللجنة: إعادة المباراة)
 */
export const RESULT_TRANSITIONS: Record<ResultStatus, readonly ResultStatus[]> = {
  scheduled: ['provisional'],
  provisional: ['provisional', 'confirmed', 'disputed', 'final'],
  confirmed: ['final'],
  disputed: ['final', 'scheduled'],
  final: [],
};

export const DISPUTE_DECISIONS = ['reject', 'correct', 'replay'] as const;
export type DisputeDecision = (typeof DISPUTE_DECISIONS)[number];
export const DISPUTE_DECISION_LABELS: Record<DisputeDecision, string> = {
  reject: 'رفض الاعتراض وتثبيت النتيجة',
  correct: 'قبول الاعتراض وتصحيح النتيجة',
  replay: 'قبول الاعتراض وإعادة المباراة',
};
/** لجنة الانضباط ثلاثة أعضاء، والقرار بأغلبية صوتين متطابقين */
export const DISPUTE_COMMITTEE_SIZE = 3;
export const DISPUTE_MAJORITY = 2;

export const MATCH_EVENT_TYPES = ['goal', 'own_goal', 'yellow_card', 'red_card', 'mvp'] as const;
export type MatchEventType = (typeof MATCH_EVENT_TYPES)[number];
export const MATCH_EVENT_LABELS: Record<MatchEventType, string> = {
  goal: 'هدف',
  own_goal: 'هدف عكسي',
  yellow_card: 'بطاقة صفراء',
  red_card: 'بطاقة حمراء',
  mvp: 'أفضل لاعب',
};

/** أدوار البطولة (حقل matches.stage) */
export const STAGE_LABELS: Record<string, string> = {
  league: 'الدوري',
  group: 'دور المجموعات',
  r64: 'دور الـ64',
  r32: 'دور الـ32',
  r16: 'دور الـ16',
  qf: 'ربع النهائي',
  sf: 'نصف النهائي',
  final: 'النهائي',
};

/** الحد الأعلى للعمر في كل فئة (null = مفتوحة) */
export const AGE_CATEGORY_MAX: Record<AgeCategory, number | null> = { open: null, u18: 18, u14: 14 };

/** هل يحق للاعب المشاركة في فئة البطولة (بسنة الميلاد، كما في isMinor) */
export function ageEligible(birthYear: number, category: AgeCategory, now: Date = new Date()): boolean {
  const max = AGE_CATEGORY_MAX[category];
  return max === null || now.getFullYear() - birthYear < max;
}

export const ROLES = [
  'super_admin',
  'content_editor',
  'sponsor_manager',
  'tournament_manager',
  'referee',
  'team_manager',
  'discipline_committee',
  'sponsor_viewer',
] as const;
export type Role = (typeof ROLES)[number];

export const MINOR_AGE = 18;
export const TIMEZONE = 'Asia/Baghdad';

/** هل اللاعب قاصر حسب سنة الميلاد (تقريبي بالسنة، يكفي لفرض ولي الأمر). */
export function isMinor(birthYear: number, now: Date = new Date()): boolean {
  return now.getFullYear() - birthYear < MINOR_AGE;
}

// ───────────── مصفوفة الصلاحيات (docs/PLAN.md — مصفوفة الأدوار للمرحلة الأولى) ─────────────

export const PERMISSIONS = [
  'content.draft',          // كتابة مسودة خبر/صفحة/شريحة
  'content.publish',        // مراجعة ونشر المحتوى والشرائح
  'slides.sponsor',         // شرائح الرعاة فقط
  'sponsors.manage',        // الرعاة والمالية والرسوم
  'sponsor.reports.view',   // تقارير الظهور والنقرات
  'tournaments.manage',     // إنشاء البطولة والقرعة والجدولة واعتماد التسجيل
  'results.enter',          // إدخال النتيجة والأحداث وصورة الورقة
  'results.confirm',        // تأكيد النتيجة من مدير الفريق
  'disputes.raise',         // تقديم اعتراض
  'disputes.decide',        // البت في الاعتراضات (لجنة الانضباط)
  'team.page.edit',         // صفحة الفريق وطلب التوثيق
  'team.players.manage',    // لاعبو الفريق
  'users.manage',           // المستخدمون والأدوار
  'audit.verify',           // سجل التدقيق والتحقق من السلسلة
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** ما يمنحه كل دور. النطاق (بطولة/فريق) يُفحص في hasPermission. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: PERMISSIONS,
  content_editor: ['content.draft', 'content.publish'],
  sponsor_manager: ['slides.sponsor', 'sponsors.manage', 'sponsor.reports.view'],
  tournament_manager: ['tournaments.manage', 'results.enter'],
  referee: ['results.enter'],
  team_manager: ['team.page.edit', 'team.players.manage', 'results.confirm', 'disputes.raise'],
  discipline_committee: ['disputes.decide'],
  sponsor_viewer: ['sponsor.reports.view'],
};

/** أدوار الإدارة: لا تعمل صلاحياتها إلا بدخول البريد + كلمة السر + TOTP. */
export const MFA_ROLES: readonly Role[] = ['super_admin', 'content_editor', 'sponsor_manager'];

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'مدير عام',
  content_editor: 'محرر محتوى',
  sponsor_manager: 'مدير الرعاة',
  tournament_manager: 'مدير البطولة',
  referee: 'حكم',
  team_manager: 'مدير فريق',
  discipline_committee: 'لجنة الانضباط',
  sponsor_viewer: 'راعٍ',
};

export interface RoleGrant { role: Role; tournamentId?: number | null; teamId?: number | null; sponsorId?: number | null }
export interface PermissionScope { tournamentId?: number | null; teamId?: number | null; sponsorId?: number | null }

/**
 * هل تمنح أدوار المستخدم الصلاحية في هذا النطاق؟
 * - الدور بلا نطاق يعمل في كل البطولات/الفرق.
 * - الدور المقيّد ببطولة أو فريق أو راعٍ لا يعمل إلا إن طابق النطاق المطلوب.
 * - أدوار الإدارة (MFA_ROLES) تُهمل إن لم يكن الدخول بـ TOTP.
 */
export function hasPermission(grants: readonly RoleGrant[], permission: Permission, scope: PermissionScope = {}, mfa = false): boolean {
  return grants.some((g) => {
    if (MFA_ROLES.includes(g.role) && !mfa) return false;
    if (!ROLE_PERMISSIONS[g.role]?.includes(permission)) return false;
    if (g.tournamentId != null && g.tournamentId !== scope.tournamentId) return false;
    if (g.teamId != null && g.teamId !== scope.teamId) return false;
    if (g.sponsorId != null && g.sponsorId !== scope.sponsorId) return false;
    return true;
  });
}

/** قائمة الصلاحيات الفعلية (للعرض في التطبيق واللوحة). */
export function permissionsOf(grants: readonly RoleGrant[], mfa = false): Permission[] {
  return PERMISSIONS.filter((p) => grants.some((g) => (!MFA_ROLES.includes(g.role) || mfa) && ROLE_PERMISSIONS[g.role]?.includes(p)));
}

/** رقم هاتف عراقي بصيغة موحّدة +9647XXXXXXXXX، أو null إن كان غير صالح. */
export function normalizeIraqiPhone(input: string): string | null {
  const digits = String(input).replace(/[\s\-()]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m = digits.match(/^(?:\+964|00964|964)?0?(7\d{9})$/);
  return m ? `+964${m[1]}` : null;
}

// ───────────── المحتوى والرعاة (الجلسة 5) ─────────────

export const CONTENT_STATUSES = ['draft', 'review', 'published', 'archived'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];
export const CONTENT_STATUS_LABELS: Record<ContentStatus, string> = {
  draft: 'مسودة',
  review: 'قيد المراجعة',
  published: 'منشور',
  archived: 'مؤرشف',
};

export const SLIDE_TYPES = ['sponsor', 'news', 'match', 'tournament', 'promo'] as const;
export type SlideType = (typeof SLIDE_TYPES)[number];
export const SLIDE_TYPE_LABELS: Record<SlideType, string> = {
  sponsor: 'شريحة راعٍ (مدفوعة)',
  news: 'خبر',
  match: 'مباراة اليوم',
  tournament: 'بطولة',
  promo: 'إعلان من ساحة',
};
/** الشرائح المدفوعة: تحتاج اعتماداً من شخص غير الذي أنشأها أو عدّلها */
export const PAID_SLIDE_TYPES: readonly SlideType[] = ['sponsor'];

export const SLIDE_EVENT_TYPES = ['impression', 'click'] as const;
export type SlideEventType = (typeof SLIDE_EVENT_TYPES)[number];

/** التطبيق والموقع يعيدان طلب السلايدر كل 30 ثانية (النتيجة النصية لشريحة «مباراة اليوم») */
export const HERO_REFRESH_SECONDS = 30;
export const HERO_MAX_SLIDES = 8;
export const LIVE_TEXT_MAX = 80;

export const POST_TYPES = ['news', 'page'] as const;
export type PostType = (typeof POST_TYPES)[number];
export const POST_TYPE_LABELS: Record<PostType, string> = { news: 'خبر', page: 'صفحة' };

export const SPONSOR_LEAD_STATUSES = ['new', 'contacted', 'closed'] as const;
export type SponsorLeadStatus = (typeof SPONSOR_LEAD_STATUSES)[number];
export const SPONSOR_LEAD_STATUS_LABELS: Record<SponsorLeadStatus, string> = {
  new: 'جديد',
  contacted: 'تم التواصل',
  closed: 'مغلق',
};

/** طلب رعاية حدث (الجلسة 11): الراعي يطلب ظهور شريحته خلال بطولة أو مباراة، ومدير الرعاة يقبل أو يرفض */
export const SPONSOR_REQUEST_STATUSES = ['pending', 'accepted', 'rejected', 'cancelled'] as const;
export type SponsorRequestStatus = (typeof SPONSOR_REQUEST_STATUSES)[number];
export const SPONSOR_REQUEST_STATUS_LABELS: Record<SponsorRequestStatus, string> = {
  pending: 'قيد المراجعة',
  accepted: 'مقبول',
  rejected: 'مرفوض',
  cancelled: 'ملغى',
};
/** مدة العرض المتاحة بالأيام، تبدأ من لحظة القبول */
export const SPONSOR_REQUEST_DAYS = [7, 14, 30] as const;
/** أقصى عدد طلبات قيد المراجعة للمستخدم الواحد */
export const SPONSOR_REQUEST_MAX_PENDING = 3;

/** نسبة النقر إلى الظهور بنسبة مئوية بمنزلتين (0 إن لم يكن ظهور) */
export function ctr(impressions: number, clicks: number): number {
  return impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0;
}

// ───────────── التطبيق وإشعارات الهاتف (الجلسة 7) ─────────────

export const PUSH_PLATFORMS = ['ios', 'android'] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/** رمز Expo Push كما يصدره expo-notifications: ExponentPushToken[...] */
export function isExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,200}\]$/.test(token);
}

/**
 * وجهة الإشعار داخل التطبيق (حقل data في الإشعار). يقرأها التطبيق ليفتح الشاشة المناسبة عند الضغط.
 * matchId ← شاشة المباراة، tournamentId ← البطولة، teamId ← الفريق، disputeId ← المباراة المعنية.
 */
export interface NotificationTarget { matchId?: number; tournamentId?: number; teamId?: number; disputeId?: number }

// ───────────── الجوائز (الجلسة 16) ─────────────

export const PRIZE_CATEGORIES = ['team_place', 'best_player'] as const;
export type PrizeCategory = (typeof PRIZE_CATEGORIES)[number];
export const PRIZE_STATUSES = ['pending', 'awarded', 'delivered', 'confirmed'] as const;
export type PrizeStatus = (typeof PRIZE_STATUSES)[number];

export const PRIZE_CATEGORY_LABELS: Record<PrizeCategory, string> = {
  team_place: 'المراكز الثلاثة الأولى',
  best_player: 'أفضل ثلاثة لاعبين',
};

export const PRIZE_STATUS_LABELS: Record<PrizeStatus, string> = {
  pending: 'الفائز لم يُحدَّد',
  awarded: 'بانتظار التسليم',
  delivered: 'سُلّمت — بانتظار تأكيد المستفيد',
  confirmed: 'سُلّمت وأكّد المستفيد الاستلام',
};

const PLACE_WORDS = ['الأول', 'الثاني', 'الثالث'];

/** اسم الجائزة: «المركز الأول» أو «أفضل لاعب — الثاني»، أو الاسم المخصص إن وُجد */
export function prizeLabel(category: PrizeCategory, rank: number, titleAr?: string | null): string {
  if (titleAr) return titleAr;
  const w = PLACE_WORDS[rank - 1] ?? String(rank);
  return category === 'team_place' ? `المركز ${w}` : `أفضل لاعب — ${w}`;
}

/** مبلغ بالدينار بأرقام 0–9 وفواصل: 1,500,000 د.ع */
export function formatIqd(amount: number): string {
  return `${new Intl.NumberFormat('en-US').format(amount)} د.ع`;
}

// ───────────── قرعة المشجعين (الجلسة 20) ─────────────

/** حالات القرعة: مسودة ← جارية (تقبل المشتركين) ⇄ متوقفة ← سُحبت، أو ملغاة */
export const DRAW_STATUSES = ['draft', 'open', 'paused', 'drawn', 'cancelled'] as const;
export type DrawStatus = (typeof DRAW_STATUSES)[number];
export const DRAW_STATUS_LABELS: Record<DrawStatus, string> = {
  draft: 'مسودة',
  open: 'جارية',
  paused: 'متوقفة مؤقتاً',
  drawn: 'سُحبت',
  cancelled: 'ملغاة',
};
/** حالة العرض: الجارية بعد موعدها ولم تتحقق أهداف رعاتها تظهر «بانتظار أهداف الرعاة» */
export type DrawState = DrawStatus | 'waiting_goals';
export const DRAW_STATE_LABELS: Record<DrawState, string> = { ...DRAW_STATUS_LABELS, waiting_goals: 'بانتظار تحقيق أهداف الرعاة' };

/** أقصى عدد جوائز (فائزين) في القرعة الواحدة */
export const DRAW_MAX_PRIZES = 10;

/** أهداف الرعاة: عدد المشتركين في القرعة، أو ظهور/نقرات شرائح الراعي منذ بدء القرعة */
export const DRAW_GOAL_METRICS = ['entries', 'impressions', 'clicks'] as const;
export type DrawGoalMetric = (typeof DRAW_GOAL_METRICS)[number];
export const DRAW_GOAL_METRIC_LABELS: Record<DrawGoalMetric, string> = {
  entries: 'عدد المشتركين في القرعة',
  impressions: 'ظهور شرائح الراعي',
  clicks: 'نقرات شرائح الراعي',
};

/** شبكات الهاتف في العراق ومقدّمات أرقامها (+964 75 كورك، 77 آسياسيل، 78 و79 زين) */
export const PHONE_OPERATORS = ['asiacell', 'zain', 'korek'] as const;
export type PhoneOperator = (typeof PHONE_OPERATORS)[number];
export const PHONE_OPERATOR_LABELS: Record<PhoneOperator, string> = {
  asiacell: 'آسياسيل',
  zain: 'زين العراق',
  korek: 'كورك',
};
const OPERATOR_PREFIX: Record<string, PhoneOperator> = { '75': 'korek', '77': 'asiacell', '78': 'zain', '79': 'zain' };

/** شبكة الرقم العراقي (بأي صيغة يقبلها normalizeIraqiPhone)، أو null */
export function phoneOperator(phone: string | null | undefined): PhoneOperator | null {
  const p = phone ? normalizeIraqiPhone(phone) : null;
  return p ? OPERATOR_PREFIX[p.slice(4, 6)] ?? null : null;
}

/** رقم مخفي للعرض العام: 0770•••4567 */
export function maskPhone(phone: string | null | undefined): string | null {
  const p = phone ? normalizeIraqiPhone(phone) : null;
  return p ? `0${p.slice(4, 7)}•••${p.slice(-4)}` : null;
}

const DRAW_RANK_WORDS = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة'];

/** اسم مركز الجائزة: «الجائزة الكبرى» للأولى، ثم «الجائزة الثانية»… */
export function drawPrizeLabel(rank: number): string {
  return rank === 1 ? 'الجائزة الكبرى' : `الجائزة ${DRAW_RANK_WORDS[rank - 1] ?? rank}`;
}

/** فئة التصميم: الكبرى، ثم المركزان الثاني والثالث بتمييز أقل، ثم الباقي */
export function drawTier(rank: number): 'grand' | 'silver' | 'bronze' | 'regular' {
  return rank === 1 ? 'grand' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'regular';
}

// ───────────── مركز التقارير (الجلسة 22) ─────────────

/**
 * أنواع التقارير الاحترافية. كل تقرير يظهر لمن يملك إحدى صلاحياته، ونطاقه يتبع نطاق الدور:
 * مدير بطولة ← بطولته، حكم ← مبارياته، مدير فريق ← فريقه، راعٍ ← راعيه. المدير العام يرى الكل.
 */
export const REPORT_KINDS = ['executive', 'tournament', 'matches', 'discipline', 'team', 'sponsors', 'finance', 'draws', 'content', 'users', 'audit'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** النطاق الذي يُختار في التقرير */
export type ReportScope = 'none' | 'tournament' | 'team' | 'sponsor';

export interface ReportDef {
  kind: ReportKind;
  title: string;
  description: string;
  /** من يراه (نص للعرض) */
  audience: string;
  group: 'الإدارة العليا' | 'البطولات والمنافسات' | 'الرعاة والمال' | 'المحتوى والمنصة';
  icon: 'dashboard' | 'trophy' | 'whistle' | 'flag' | 'shield' | 'chart' | 'coins' | 'ball' | 'news' | 'users' | 'audit';
  /** أي صلاحية منها تكفي لظهوره */
  permissions: readonly Permission[];
  scope: ReportScope;
  /** هل للفترة (من/إلى) أثر على أرقامه */
  usesPeriod: boolean;
}

export const REPORT_DEFS: Record<ReportKind, ReportDef> = {
  executive: {
    kind: 'executive', title: 'التقرير التنفيذي للمنصة', group: 'الإدارة العليا', icon: 'dashboard', scope: 'none', usesPeriod: true,
    description: 'صورة شاملة للمنصة: النمو، البطولات والمباريات، الرعاة والظهور، المال والجوائز، مع المقارنة بالفترة السابقة.',
    audience: 'المدير العام', permissions: ['users.manage'],
  },
  tournament: {
    kind: 'tournament', title: 'تقرير البطولة', group: 'البطولات والمنافسات', icon: 'trophy', scope: 'tournament', usesPeriod: false,
    description: 'ملف البطولة الكامل: الفرق والتسجيل، تقدّم المباريات، الترتيب والهدافون، الانضباط، الرسوم والجوائز.',
    audience: 'المدير العام · مدير البطولة', permissions: ['tournaments.manage'],
  },
  matches: {
    kind: 'matches', title: 'تقرير المباريات والحكام', group: 'البطولات والمنافسات', icon: 'whistle', scope: 'tournament', usesPeriod: true,
    description: 'المباريات في الفترة بحالة نتائجها، النتائج المتأخرة وغير المؤكدة، وأداء كل حكم (المباريات والنتائج والاعتراضات).',
    audience: 'المدير العام · مدير البطولة · الحكم (مبارياته)', permissions: ['tournaments.manage', 'results.enter'],
  },
  discipline: {
    kind: 'discipline', title: 'تقرير الانضباط والاعتراضات', group: 'البطولات والمنافسات', icon: 'flag', scope: 'tournament', usesPeriod: true,
    description: 'الاعتراضات وقراراتها ومدة البت، والبطاقات الصفراء والحمراء حسب الفريق واللاعب.',
    audience: 'المدير العام · لجنة الانضباط · مدير البطولة', permissions: ['disputes.decide', 'tournaments.manage'],
  },
  team: {
    kind: 'team', title: 'تقرير الفريق', group: 'البطولات والمنافسات', icon: 'shield', scope: 'team', usesPeriod: false,
    description: 'سجل الفريق: اللاعبون وأهدافهم وبطاقاتهم، المباريات والنتائج، البطولات المسجّل فيها، والتوثيق والجوائز.',
    audience: 'المدير العام · مدير البطولة · مدير الفريق (فريقه)', permissions: ['tournaments.manage', 'team.page.edit'],
  },
  sponsors: {
    kind: 'sponsors', title: 'تقرير أداء الرعاة', group: 'الرعاة والمال', icon: 'chart', scope: 'sponsor', usesPeriod: true,
    description: 'الظهور والنقرات ونسبة النقر يوماً بيوم، لكل شريحة ولكل بطولة، مع المقارنة بالفترة السابقة وطلبات الرعاية.',
    audience: 'المدير العام · مدير الرعاة · الراعي (راعيه)', permissions: ['sponsor.reports.view'],
  },
  finance: {
    kind: 'finance', title: 'التقرير المالي', group: 'الرعاة والمال', icon: 'coins', scope: 'none', usesPeriod: true,
    description: 'رسوم الاشتراك المحصّلة والمتوقعة لكل بطولة، الجوائز المعلنة والمسلّمة، جوائز القرعة، وطلبات الرعاية المقبولة.',
    audience: 'المدير العام · مدير الرعاة', permissions: ['sponsors.manage'],
  },
  draws: {
    kind: 'draws', title: 'تقرير قرعة المشجعين', group: 'الرعاة والمال', icon: 'ball', scope: 'sponsor', usesPeriod: true,
    description: 'المشتركون يوماً بيوم وحسب الشبكة، تقدّم أهداف الرعاة، الفائزون وحالة التسليم.',
    audience: 'المدير العام · مدير الرعاة · الراعي (قرعاته)', permissions: ['sponsors.manage', 'sponsor.reports.view'],
  },
  content: {
    kind: 'content', title: 'تقرير المحتوى', group: 'المحتوى والمنصة', icon: 'news', scope: 'none', usesPeriod: true,
    description: 'الأخبار والصفحات والشرائح حسب الحالة، النشر في الفترة، الكتّاب، وما ينتظر المراجعة.',
    audience: 'المدير العام · محرر المحتوى', permissions: ['content.draft', 'content.publish'],
  },
  users: {
    kind: 'users', title: 'تقرير المستخدمين والنمو', group: 'المحتوى والمنصة', icon: 'users', scope: 'none', usesPeriod: true,
    description: 'التسجيلات يوماً بيوم، الحسابات حسب الحالة والشبكة، الأدوار، القاصرون وأولياء الأمور، والأجهزة المفعّلة للإشعارات.',
    audience: 'المدير العام', permissions: ['users.manage'],
  },
  audit: {
    kind: 'audit', title: 'تقرير الأمان والتدقيق', group: 'المحتوى والمنصة', icon: 'audit', scope: 'none', usesPeriod: true,
    description: 'سلامة سلسلة سجل التدقيق، العمليات حسب النوع والمنفّذ ويوماً بيوم، ودخول الإدارة بالتحقق الثنائي.',
    audience: 'المدير العام', permissions: ['audit.verify'],
  },
};

export const REPORT_GROUPS = ['الإدارة العليا', 'البطولات والمنافسات', 'الرعاة والمال', 'المحتوى والمنصة'] as const;

/** التقارير المتاحة لأدوار المستخدم (أي نطاق). أدوار الإدارة لا تُحسب بلا TOTP كما في hasPermission. */
export function reportsFor(grants: readonly RoleGrant[], mfa = false): ReportKind[] {
  return REPORT_KINDS.filter((k) => REPORT_DEFS[k].permissions.some((p) =>
    grants.some((g) => (!MFA_ROLES.includes(g.role) || mfa) && ROLE_PERMISSIONS[g.role]?.includes(p))));
}

/** نفس الفحص من قائمة الصلاحيات الفعلية (الواجهة: me.permissions) */
export function reportsForPermissions(perms: readonly string[]): ReportKind[] {
  return REPORT_KINDS.filter((k) => REPORT_DEFS[k].permissions.some((p) => perms.includes(p)));
}

/* ───── بطاقات المباريات (الجلسة 23) ───── */

export type MatchSide = 'home' | 'away' | 'draw';

/** الفائز من النتيجة (وركلات الترجيح عند التعادل). null قبل إدخال النتيجة */
export function matchWinner(m: { homeScore: number | null; awayScore: number | null; homePens?: number | null; awayPens?: number | null }): MatchSide | null {
  if (m.homeScore === null || m.awayScore === null) return null;
  if (m.homeScore !== m.awayScore) return m.homeScore > m.awayScore ? 'home' : 'away';
  if (m.homePens != null && m.awayPens != null && m.homePens !== m.awayPens) return m.homePens > m.awayPens ? 'home' : 'away';
  return 'draw';
}

/**
 * العدّ التنازلي لبطاقة المباراة المجدولة: «بعد 45 دقيقة»، «بعد 3 س 20 د»، «بعد يومين».
 * soon = خلال ساعة، started = حلّ موعدها ولم تُدخل نتيجتها بعد. null إن لم يُحدَّد الموعد.
 */
export function kickoffCountdown(iso: string | null | undefined, now = Date.now()): { label: string; soon: boolean; started: boolean } | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const mins = Math.ceil((t - now) / 60_000);
  if (mins <= 0) return { label: 'حان موعدها', soon: true, started: true };
  if (mins < 60) return { label: mins === 1 ? 'بعد دقيقة' : mins === 2 ? 'بعد دقيقتين' : `بعد ${mins} ${mins <= 10 ? 'دقائق' : 'دقيقة'}`, soon: true, started: false };
  const hours = Math.floor(mins / 60);
  if (hours < 24) { const m = mins % 60; return { label: m ? `بعد ${hours} س ${m} د` : hours === 1 ? 'بعد ساعة' : hours === 2 ? 'بعد ساعتين' : `بعد ${hours} ${hours <= 10 ? 'ساعات' : 'ساعة'}`, soon: false, started: false }; }
  const days = Math.round(hours / 24);
  return { label: days === 1 ? 'بعد يوم' : days === 2 ? 'بعد يومين' : `بعد ${days} ${days <= 10 ? 'أيام' : 'يوماً'}`, soon: false, started: false };
}

/** «اليوم» / «غداً» / «أمس» بتوقيت بغداد، وإلا null (يُعرض التاريخ) */
export function matchDayWord(iso: string | null | undefined, now = Date.now()): 'اليوم' | 'غداً' | 'أمس' | null {
  if (!iso) return null;
  const day = (t: number) => Math.floor((t + 3 * 3600_000) / 86400_000); // بغداد UTC+3 بلا توقيت صيفي
  const d = day(new Date(iso).getTime()) - day(now);
  return d === 0 ? 'اليوم' : d === 1 ? 'غداً' : d === -1 ? 'أمس' : null;
}

/** وسم الدور في بطاقة المباراة: «ربع النهائي» لأدوار خروج المغلوب، وإلا «الجولة 3» */
export function matchRoundLabel(m: { stage?: string | null; round?: number | null }): string | null {
  if (m.stage && !['league', 'group'].includes(m.stage) && STAGE_LABELS[m.stage]) return STAGE_LABELS[m.stage];
  if (m.round) return `${m.stage === 'group' ? 'المجموعات · ' : ''}الجولة ${m.round}`;
  return m.stage ? STAGE_LABELS[m.stage] ?? null : null;
}

/* ───────────────────────── فقاعة الراعي الدائم (الجلسة 24) ─────────────────────────
 * متى ولمن وكم مرة تظهر الفقاعة. منطق خالص مشترك بين الموقع والتطبيق والخادم، يُختبر وحده.
 * الحالة تُحفظ في الجهاز (localStorage / AsyncStorage)، والخادم يفرض الحد اليومي نفسه عند القياس.
 */

/** فئة المشاهد: الأكثر انشغالاً بعمل في المنصة يرى الفقاعة أقل */
export type BubbleAudience = 'fan' | 'player' | 'team_manager' | 'official' | 'staff';
export const BUBBLE_AUDIENCE_LABELS: Record<BubbleAudience, string> = {
  fan: 'زائر أو مشجع', player: 'لاعب', team_manager: 'مدير فريق', official: 'حكم أو مدير بطولة أو لجنة', staff: 'الإدارة والرعاة',
};

/** الحدود — لكل جهاز، باليوم بتوقيت بغداد، ومجموعة لكل الرعاة الدائمين معاً */
export const BUBBLE_RULES: Record<BubbleAudience, { perDay: number; gapMin: number }> = {
  fan: { perDay: 3, gapMin: 45 },
  player: { perDay: 3, gapMin: 45 },
  team_manager: { perDay: 2, gapMin: 90 },
  official: { perDay: 1, gapMin: 0 },
  staff: { perDay: 1, gapMin: 0 }, // يرونها للتأكد منها، ولا تُحسب في أرقام الراعي
};
export const BUBBLE_SHOW_MS = 5000;          // مدة الظهور الكامل (بعد اكتمال الانبثاق) — طلب المالك
export const BUBBLE_SETTLE_MS = 2000;        // بعد استقرار الشاشة (وبعد شاشة البداية)
export const BUBBLE_SESSION_GAP_MIN = 30;    // غياب 30 دقيقة = جلسة جديدة
export const BUBBLE_PER_SESSION = 1;
export const BUBBLE_VIEWABLE_MS = 1000;      // لا يُحسب ظهوراً إلا إن بقيت ظاهرة ثانية كاملة
export const BUBBLE_FATIGUE_DISMISSALS = 3;  // 3 إغلاقات متتالية بلا نقرة…
export const BUBBLE_FATIGUE_DAYS = 7;        // …= فقاعة واحدة يومياً لمدة 7 أيام
/** أقصى ظهور فقاعة يقبله الخادم لجهاز واحد في اليوم (أعلى حد بين الفئات) */
export const BUBBLE_SERVER_MAX_PER_DAY = 3;
/** الشاشات التي تظهر فيها — لا تظهر أبداً في الإدخال والإدارة والدخول وبوابة الراعي */
export const BUBBLE_SCREENS = ['home', 'tournament', 'match'] as const;
export type BubbleScreen = (typeof BUBBLE_SCREENS)[number];

export function bubbleAudience(roles: readonly string[] | null | undefined, isPlayer = false): BubbleAudience {
  const r = roles ?? [];
  if (r.some((x) => x === 'super_admin' || x === 'content_editor' || x === 'sponsor_manager' || x === 'sponsor_viewer')) return 'staff';
  if (r.some((x) => x === 'referee' || x === 'tournament_manager' || x === 'discipline_committee')) return 'official';
  if (r.includes('team_manager')) return 'team_manager';
  return isPlayer ? 'player' : 'fan';
}

/** اليوم بتوقيت بغداد (UTC+3 ثابت، بلا توقيت صيفي) */
export function baghdadDay(t: number): string {
  return new Date(t + 3 * 3600_000).toISOString().slice(0, 10);
}

export interface BubbleState {
  day: string;                       // يوم العدّ
  count: number;                     // ظهور اليوم
  last: number;                      // آخر ظهور (ms)
  seen: Record<string, number>;      // ظهور كل راعٍ اليوم (للتناوب)
  sessionAt: number;                 // بداية الجلسة الحالية
  sessionCount: number;
  activeAt: number;                  // آخر نشاط (لتحديد الجلسة)
  dismissStreak: number;             // إغلاقات متتالية بلا نقرة
  quietUntil: number;                // نهاية فترة «فقاعة واحدة يومياً»
}
export const BUBBLE_EMPTY: BubbleState = { day: '', count: 0, last: 0, seen: {}, sessionAt: 0, sessionCount: 0, activeAt: 0, dismissStreak: 0, quietUntil: 0 };

export function parseBubbleState(raw: string | null | undefined): BubbleState {
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== 'object') return { ...BUBBLE_EMPTY };
    const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
    const seen: Record<string, number> = {};
    if (v.seen && typeof v.seen === 'object') for (const [k, x] of Object.entries(v.seen)) seen[k] = n(x);
    return { day: typeof v.day === 'string' ? v.day : '', count: n(v.count), last: n(v.last), seen, sessionAt: n(v.sessionAt), sessionCount: n(v.sessionCount), activeAt: n(v.activeAt), dismissStreak: n(v.dismissStreak), quietUntil: n(v.quietUntil) };
  } catch { return { ...BUBBLE_EMPTY }; }
}

/** يجدد اليوم والجلسة قبل أي قرار: يوم جديد يصفّر العدّ، وغياب 30 دقيقة يبدأ جلسة جديدة */
export function bubbleTouch(s: BubbleState, now: number): BubbleState {
  const day = baghdadDay(now);
  let next = s.day === day ? { ...s } : { ...s, day, count: 0, seen: {} };
  if (!next.activeAt || now - next.activeAt >= BUBBLE_SESSION_GAP_MIN * 60_000) next = { ...next, sessionAt: now, sessionCount: 0 };
  return { ...next, activeAt: now };
}

export type BubbleBlock = 'none' | 'day_cap' | 'session_cap' | 'gap' | 'screen';

/**
 * هل تظهر الآن، وأي راعٍ؟ الراعي = الأقل ظهوراً لهذا الجهاز اليوم، ثم بترتيب اللوحة.
 * الحالة يجب أن تكون قد مرّت بـ bubbleTouch.
 */
export function bubbleDecide(
  s: BubbleState, now: number, audience: BubbleAudience, screen: string, bannerIds: readonly number[],
): { show: true; bannerId: number } | { show: false; reason: BubbleBlock } {
  if (!bannerIds.length) return { show: false, reason: 'none' };
  if (!(BUBBLE_SCREENS as readonly string[]).includes(screen)) return { show: false, reason: 'screen' };
  const rule = BUBBLE_RULES[audience];
  const perDay = now < s.quietUntil ? Math.min(1, rule.perDay) : rule.perDay;
  if (s.count >= perDay) return { show: false, reason: 'day_cap' };
  if (s.sessionCount >= BUBBLE_PER_SESSION) return { show: false, reason: 'session_cap' };
  if (s.last && now - s.last < rule.gapMin * 60_000) return { show: false, reason: 'gap' };
  let best = bannerIds[0];
  for (const id of bannerIds) if ((s.seen[id] ?? 0) < (s.seen[best] ?? 0)) best = id;
  return { show: true, bannerId: best };
}

export function bubbleShown(s: BubbleState, now: number, bannerId: number): BubbleState {
  return { ...s, count: s.count + 1, sessionCount: s.sessionCount + 1, last: now, seen: { ...s.seen, [bannerId]: (s.seen[bannerId] ?? 0) + 1 } };
}

/** نقرة تصفّر الإرهاق؛ إغلاق يدوي يزيده، والثالث المتتالي يبدأ أسبوع «فقاعة واحدة يومياً» */
export function bubbleReacted(s: BubbleState, now: number, action: 'click' | 'dismiss'): BubbleState {
  if (action === 'click') return { ...s, dismissStreak: 0 };
  const streak = s.dismissStreak + 1;
  return streak >= BUBBLE_FATIGUE_DISMISSALS
    ? { ...s, dismissStreak: 0, quietUntil: now + BUBBLE_FATIGUE_DAYS * 86_400_000 }
    : { ...s, dismissStreak: streak };
}
