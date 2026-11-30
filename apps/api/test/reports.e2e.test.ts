/**
 * اختبار تكامل الجلسة 22: مركز التقارير — كل تقرير يُبنى على قاعدة حقيقية، وكل دور يرى تقاريره ونطاقه فقط،
 * والتصدير CSV يعمل، وكل عرض وتصدير يُكتب في سجل التدقيق.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { Client } from 'pg';
import { REPORT_KINDS } from '@saha/shared';
import { hashPassword, totpCode } from '../src/auth/crypto';

const PORT = 3100 + randomInt(0, 800);
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const db = new Client({ connectionString: process.env.DATABASE_URL });
let server: ChildProcess;
let log = '';

const run = Date.now() % 1_000_000;
let seq = 0;
const newPhone = () => `078${String(run).padStart(6, '0')}${String(++seq).padStart(2, '0')}`;
let ipSeq = 0;
const fakeIp = () => `10.${(run >> 8) & 255}.${(run + 22) & 255}.${++ipSeq}`;

async function api(method: string, path: string, body?: unknown, token?: string, ip?: string) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(ip ? { 'x-forwarded-for': ip } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json as any };
}

async function login(fullName: string, birthYear = 1990) {
  const phone = newPhone();
  const ip = fakeIp();
  expect((await api('POST', '/auth/otp/request', { phone }, undefined, ip)).status).toBe(200);
  const r = await api('POST', '/auth/otp/verify', { phone, code: '000000', fullName, birthYear }, undefined, ip);
  expect(r.body.accessToken, JSON.stringify(r.body)).toBeTruthy();
  const me = await api('GET', '/me', undefined, r.body.accessToken);
  return { token: r.body.accessToken as string, id: me.body.id as number };
}

const slug = (s: string) => `e2e-rep-${s}-${run}`;
const section = (doc: any, id: string) => doc.sections.find((s: any) => s.id === id);
const kpi = (doc: any, label: string) => doc.kpis.find((k: any) => k.label === label)?.value;

let admin = '';
let t1 = 0, t2 = 0;
const teams: number[] = [];
let tm: { token: string; id: number };
let ref: { token: string; id: number };
let mgr: { token: string; id: number };
let viewer: { token: string; id: number };
let outsider: { token: string; id: number };
let s1 = 0, s2 = 0;
const slides: number[] = [];

beforeAll(async () => {
  await db.connect();
  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(PORT), NODE_ENV: 'test', OTP_PROVIDER: 'dev', PUSH_PROVIDER: 'off',
    JWT_SECRET: 'test-jwt-secret-'.padEnd(48, 'x'), JWT_REFRESH_SECRET: 'test-refresh-secret-'.padEnd(48, 'y'),
  };
  delete env.REDIS_URL;
  server = spawn(process.execPath, ['dist/src/main.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout?.on('data', (d) => { log += d; });
  server.stderr?.on('data', (d) => { log += d; });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* ننتظر */ }
    await new Promise((r) => setTimeout(r, 500));
    if (i === 59) throw new Error(`الخادم لم يقلع:\n${log}`);
  }
  const email = `t22-admin-${run}@test.saha`;
  const { rows } = await db.query(
    `INSERT INTO users (email, full_name, birth_year, password_hash, updated_at) VALUES ($1,'مدير عام الجلسة 22',1980,$2, now()) RETURNING id`,
    [email, hashPassword('كلمة-سر-الجلسة-22')],
  );
  await db.query(`INSERT INTO user_roles (user_id, role) VALUES ($1,'super_admin')`, [rows[0].id]);
  const ip = fakeIp();
  const l1 = await api('POST', '/auth/admin/login', { email, password: 'كلمة-سر-الجلسة-22' }, undefined, ip);
  const setup = await api('POST', '/auth/admin/totp/setup', {}, l1.body.setupToken, ip);
  admin = (await api('POST', '/auth/admin/totp/enable', { code: totpCode(setup.body.secret) }, l1.body.setupToken, ip)).body.accessToken;
  expect(admin).toBeTruthy();

  // بطولتان: الأولى بفريقين ومباراتين (واحدة لحكم الاختبار)، والثانية فارغة
  t1 = (await api('POST', '/tournaments', { nameAr: 'دوري تقارير الاختبار', slug: slug('a'), kind: 'popular_teams', format: 'league', maxTeams: 4 }, admin)).body.id;
  t2 = (await api('POST', '/tournaments', { nameAr: 'بطولة أخرى', slug: slug('b'), kind: 'popular_teams', format: 'league', maxTeams: 4 }, admin)).body.id;
  expect(t1 && t2).toBeTruthy();
  expect((await api('POST', `/tournaments/${t1}/status`, { status: 'registration' }, admin)).status).toBe(200);
  const mgrs: { token: string; id: number }[] = [];
  for (let i = 1; i <= 2; i++) {
    const u = await login(`مدير فريق التقارير ${i}`);
    const team = await api('POST', '/teams', { nameAr: `فريق التقارير ${i}`, city: 'بغداد' }, u.token);
    expect(team.status, JSON.stringify(team.body)).toBe(201);
    teams.push(team.body.id); mgrs.push(u);
    const r = await api('POST', `/tournaments/${t1}/registrations`, { teamId: team.body.id }, u.token);
    expect((await api('POST', `/tournaments/${t1}/registrations/${r.body.id}/decision`, { approve: true }, admin)).body.status).toBe('approved');
  }
  mgr = mgrs[0];
  tm = await login('مدير بطولة التقارير');
  await db.query(`INSERT INTO user_roles (user_id, role, tournament_id) VALUES ($1,'tournament_manager',$2)`, [tm.id, t1]);
  ref = await login('حكم التقارير');
  await db.query(`INSERT INTO user_roles (user_id, role) VALUES ($1,'referee')`, [ref.id]);
  const m1 = await db.query(
    `INSERT INTO matches (tournament_id, home_team_id, away_team_id, kickoff_at, referee_id, home_score, away_score, result_status, result_entered_at, finalized_at)
     VALUES ($1,$2,$3, now() - interval '2 days', $4, 3, 1, 'final', now() - interval '2 days' + interval '2 hours', now() - interval '1 day') RETURNING id`,
    [t1, teams[0], teams[1], ref.id],
  );
  await db.query(`INSERT INTO matches (tournament_id, home_team_id, away_team_id, kickoff_at, result_status) VALUES ($1,$2,$3, now() - interval '1 day', 'scheduled')`, [t1, teams[1], teams[0]]);
  await db.query(`INSERT INTO match_events (match_id, team_id, type, minute) VALUES ($1,$2,'yellow_card',30), ($1,$3,'red_card',80)`, [m1.rows[0].id, teams[0], teams[1]]);

  // راعيان: الأول له 5 ظهور ونقرتان اليوم، والثاني 3 ظهور
  s1 = (await db.query(`INSERT INTO sponsors (name_ar) VALUES ($1) RETURNING id`, [`راعي التقارير ${run}`])).rows[0].id;
  s2 = (await db.query(`INSERT INTO sponsors (name_ar) VALUES ($1) RETURNING id`, [`راعٍ آخر ${run}`])).rows[0].id;
  for (const [sid, imp, clk] of [[s1, 5, 2], [s2, 3, 0]] as const) {
    const sl = (await db.query(`INSERT INTO hero_slides (type, title_ar, sponsor_id, tournament_id, updated_at) VALUES ('sponsor',$1,$2,$3, now()) RETURNING id`, [`شريحة ${sid}`, sid, t1])).rows[0].id;
    slides.push(sl);
    for (let i = 0; i < imp; i++) await db.query(`INSERT INTO slide_events (slide_id, type, device_id, day) VALUES ($1,'impression',$2,(now() AT TIME ZONE 'Asia/Baghdad')::date)`, [sl, `dev-${run}-${sid}-${i}`]);
    for (let i = 0; i < clk; i++) await db.query(`INSERT INTO slide_events (slide_id, type, device_id, day) VALUES ($1,'click',$2,(now() AT TIME ZONE 'Asia/Baghdad')::date)`, [sl, `dev-${run}-${sid}-${i}`]);
  }
  viewer = await login('مندوب الراعي');
  await db.query(`INSERT INTO user_roles (user_id, role, sponsor_id) VALUES ($1,'sponsor_viewer',$2)`, [viewer.id, s1]);
  outsider = await login('متفرج التقارير');
}, 120_000);

afterAll(async () => {
  server?.kill();
  if (slides.length) await db.query(`DELETE FROM hero_slides WHERE id = ANY($1)`, [slides]);
  await db.query(`DELETE FROM sponsors WHERE id = ANY($1)`, [[s1, s2]]);
  await db.query(`DELETE FROM tournaments WHERE slug LIKE $1`, [`e2e-rep-%-${run}`]);
  if (teams.length) await db.query(`DELETE FROM teams WHERE id = ANY($1)`, [teams]);
  await db.end();
  if (process.env.SHOW_API_LOG) console.log(log);
});

describe('الجلسة 22 — مركز التقارير', () => {
  it('المدير العام يرى التقارير الأحد عشر، وكل تقرير يُبنى بالشكل الموحّد', async () => {
    const c = await api('GET', '/reports', undefined, admin);
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect(c.body.reports.map((r: any) => r.kind)).toEqual([...REPORT_KINDS]);
    for (const kind of REPORT_KINDS) {
      const qs = kind === 'tournament' ? `?tournamentId=${t1}` : kind === 'team' ? `?teamId=${teams[0]}` : '';
      const r = await api('GET', `/reports/${kind}${qs}`, undefined, admin);
      expect(r.status, `${kind}: ${JSON.stringify(r.body)}\n${log.slice(-3000)}`).toBe(200);
      expect(r.body.kind).toBe(kind);
      expect(r.body.title.length).toBeGreaterThan(3);
      expect(r.body.reference).toMatch(/^SAHA-[A-Z]{3}-\d{8}-[0-9A-F]{4}$/);
      expect(Array.isArray(r.body.kpis) && r.body.kpis.length > 0).toBe(true);
      expect(Array.isArray(r.body.sections) && r.body.sections.length > 0).toBe(true);
      expect(r.body.preparedFor.roles).toContain('مدير عام');
    }
  });

  it('الأرقام صحيحة: البطولة، المباريات، الانضباط، الفريق، الرعاة', async () => {
    const t = (await api('GET', `/reports/tournament?tournamentId=${t1}`, undefined, admin)).body;
    expect(kpi(t, 'الأهداف')).toBe(4);
    expect(kpi(t, 'المباريات')).toBe('1/2');
    expect(section(t, 'standings').rows[0]).toMatchObject({ team: 'فريق التقارير 1', pts: 3, gf: 3, ga: 1 });

    const m = (await api('GET', `/reports/matches?tournamentId=${t1}`, undefined, admin)).body;
    expect(section(m, 'list').rows).toHaveLength(2);
    expect(kpi(m, 'متأخرة بلا نتيجة')).toBe(1);
    expect(section(m, 'referees').rows[0]).toMatchObject({ name: 'حكم التقارير', assigned: 1, entered: 1, delay: 2 });

    const d = (await api('GET', `/reports/discipline?tournamentId=${t1}`, undefined, admin)).body;
    expect(kpi(d, 'بطاقات صفراء')).toBe(1);
    expect(kpi(d, 'بطاقات حمراء')).toBe(1);

    const tm1 = (await api('GET', `/reports/team?teamId=${teams[0]}`, undefined, admin)).body;
    expect(kpi(tm1, 'فوز / تعادل / خسارة')).toBe('1 / 0 / 0');

    const s = (await api('GET', `/reports/sponsors?sponsorId=${s1}`, undefined, admin)).body;
    expect(kpi(s, 'مرات الظهور')).toBe('5');
    expect(kpi(s, 'النقرات')).toBe('2');
    expect(kpi(s, 'نسبة النقر')).toBe('40%');
    expect(s.scopeLabel).toBe(`راعي التقارير ${run}`);
  });

  it('الحكم يرى تقرير المباريات وحده، وفيه مبارياته فقط', async () => {
    const c = await api('GET', '/reports', undefined, ref.token);
    expect(c.body.reports.map((r: any) => r.kind)).toEqual(['matches']);
    const r = await api('GET', '/reports/matches', undefined, ref.token);
    expect(r.status).toBe(200);
    expect(r.body.scopeLabel).toBe('مبارياتي حَكَماً');
    expect(section(r.body, 'list').rows.filter((x: any) => x.tournament === 'دوري تقارير الاختبار')).toHaveLength(1);
    expect((await api('GET', '/reports/executive', undefined, ref.token)).status).toBe(403);
    expect((await api('GET', `/reports/tournament?tournamentId=${t1}`, undefined, ref.token)).status).toBe(403);
  });

  it('مدير البطولة يرى بطولته فقط', async () => {
    const r = await api('GET', '/reports/tournament', undefined, tm.token);
    expect(r.status).toBe(200);
    expect(r.body.scopeLabel).toContain('دوري تقارير الاختبار');
    expect((await api('GET', `/reports/tournament?tournamentId=${t2}`, undefined, tm.token)).status).toBe(403);
    expect((await api('GET', `/reports/team?teamId=${teams[1]}`, undefined, tm.token)).status).toBe(200); // فريق مسجّل في بطولته
    expect((await api('GET', '/reports/sponsors', undefined, tm.token)).status).toBe(403);
  });

  it('مدير الفريق يرى فريقه فقط', async () => {
    const c = await api('GET', '/reports', undefined, mgr.token);
    expect(c.body.reports.map((r: any) => r.kind)).toEqual(['team']);
    expect((await api('GET', `/reports/team?teamId=${teams[0]}`, undefined, mgr.token)).status).toBe(200);
    expect((await api('GET', `/reports/team?teamId=${teams[1]}`, undefined, mgr.token)).status).toBe(403);
  });

  it('الراعي يرى راعيه فقط بأرقامه', async () => {
    const c = await api('GET', '/reports', undefined, viewer.token);
    expect(c.body.reports.map((r: any) => r.kind)).toEqual(['sponsors', 'draws']);
    expect(c.body.reports[0].options).toEqual([{ id: s1, label: `راعي التقارير ${run}` }]);
    const r = await api('GET', '/reports/sponsors', undefined, viewer.token);
    expect(r.status).toBe(200);
    expect(kpi(r.body, 'مرات الظهور')).toBe('5');
    expect(section(r.body, 'ranking')).toBeUndefined();
    expect((await api('GET', `/reports/sponsors?sponsorId=${s2}`, undefined, viewer.token)).status).toBe(403);
    expect((await api('GET', '/reports/draws', undefined, viewer.token)).status).toBe(200);
    expect((await api('GET', '/reports/finance', undefined, viewer.token)).status).toBe(403);
  });

  it('مستخدم بلا دور لا يرى تقارير، والتقرير غير المعروف 404، والفترة غير الصحيحة 400', async () => {
    expect((await api('GET', '/reports', undefined, outsider.token)).body.reports).toEqual([]);
    expect((await api('GET', '/reports/sponsors', undefined, outsider.token)).status).toBe(403);
    expect((await api('GET', '/reports', undefined)).status).toBe(401);
    expect((await api('GET', '/reports/nothing', undefined, admin)).status).toBe(404);
    expect((await api('GET', '/reports/users?from=2026-12-10&to=2026-12-01', undefined, admin)).body.code).toBe('INVALID_RANGE');
  });

  it('التصدير CSV يعمل ويُكتب العرض والتصدير في سجل التدقيق', async () => {
    const res = await fetch(`${BASE}/reports/sponsors/csv?sponsorId=${s1}`, { headers: { authorization: `Bearer ${viewer.token}` } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toContain(`saha-report-sponsors-${s1}-`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM ليقرأ Excel العربية (text() يحذفه)
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('تقرير أداء الرعاة');
    expect(text).toContain('مرات الظهور,5');
    const forbidden = await fetch(`${BASE}/reports/sponsors/csv?sponsorId=${s2}`, { headers: { authorization: `Bearer ${viewer.token}` } });
    expect(forbidden.status).toBe(403);
    const a = await db.query(`SELECT action FROM audit_log WHERE actor_user_id = $1 AND entity = 'report'`, [viewer.id]);
    expect(a.rows.map((r) => r.action)).toEqual(expect.arrayContaining(['report.view', 'report.export']));
    expect((await db.query(`SELECT ok FROM audit_verify()`)).rows[0].ok).toBe(true);
  });
});
