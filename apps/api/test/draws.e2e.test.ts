/**
 * اختبار تكامل الجلسة 20: قرعة المشجعين — الإنشاء والتشغيل والإيقاف، الشرط الحصري للشبكات،
 * أهداف الرعاة شرطٌ للسحب، السحب التلقائي في موعده والتحقق منه، تجميد النتيجة، والتسليم.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { Client } from 'pg';
import { hashPassword, totpCode } from '../src/auth/crypto';

const PORT = 3100 + randomInt(0, 800);
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const db = new Client({ connectionString: process.env.DATABASE_URL });
let server: ChildProcess;
let log = '';

const run = Date.now() % 1_000_000;
let seq = 0;
/** الشبكة من المقدّمة: 077 آسياسيل، 078/079 زين */
const newPhone = (prefix = '079') => `${prefix}${String(run).padStart(6, '0')}${String(++seq).padStart(2, '0')}`;
let ipSeq = 0;
const fakeIp = () => `10.${(run >> 8) & 255}.${(run + 23) & 255}.${++ipSeq}`;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(method: string, path: string, body?: unknown, token?: string, ip?: string) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(ip ? { 'x-forwarded-for': ip } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json as any };
}

async function login(fullName: string, prefix = '079') {
  const phone = newPhone(prefix);
  const ip = fakeIp();
  expect((await api('POST', '/auth/otp/request', { phone }, undefined, ip)).status).toBe(200);
  const r = await api('POST', '/auth/otp/verify', { phone, code: '000000', fullName, birthYear: 1992 }, undefined, ip);
  expect(r.body.accessToken, JSON.stringify(r.body)).toBeTruthy();
  const me = await api('GET', '/me', undefined, r.body.accessToken);
  return { token: r.body.accessToken as string, id: me.body.id as number, phone, name: fullName };
}

let admin = '';
let sponsorA = 0;
let sponsorB = 0;
let slideId = 0;
const drawIds: number[] = [];
const fans: Awaited<ReturnType<typeof login>>[] = [];
let asia: Awaited<ReturnType<typeof login>>;

const future = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const prizes = Array.from({ length: 10 }, (_, i) => ({ titleAr: i === 0 ? 'سيارة كيا' : `جائزة رقم ${i + 1}`, amountIqd: (10 - i) * 100_000 }));

beforeAll(async () => {
  await db.connect();
  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(PORT), NODE_ENV: 'test', OTP_PROVIDER: 'dev', PUSH_PROVIDER: 'off', DRAW_SWEEP_SECONDS: '1',
    JWT_SECRET: 'test-jwt-secret-'.padEnd(48, 'x'), JWT_REFRESH_SECRET: 'test-refresh-secret-'.padEnd(48, 'y'),
  };
  delete env.REDIS_URL;
  server = spawn(process.execPath, ['dist/src/main.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout?.on('data', (d) => { log += d; });
  server.stderr?.on('data', (d) => { log += d; });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) break; } catch { /* ننتظر */ }
    await sleep(500);
    if (i === 59) throw new Error(`الخادم لم يقلع:\n${log}`);
  }
  const email = `t20-admin-${run}@test.saha`;
  const { rows } = await db.query(
    `INSERT INTO users (email, full_name, birth_year, password_hash, updated_at) VALUES ($1,'مدير عام الجلسة 20',1980,$2, now()) RETURNING id`,
    [email, hashPassword('كلمة-سر-الجلسة-20')],
  );
  await db.query(`INSERT INTO user_roles (user_id, role) VALUES ($1,'super_admin')`, [rows[0].id]);
  const ip = fakeIp();
  const l1 = await api('POST', '/auth/admin/login', { email, password: 'كلمة-سر-الجلسة-20' }, undefined, ip);
  const setup = await api('POST', '/auth/admin/totp/setup', {}, l1.body.setupToken, ip);
  const en = await api('POST', '/auth/admin/totp/enable', { code: totpCode(setup.body.secret) }, l1.body.setupToken, ip);
  admin = en.body.accessToken;
  expect(admin).toBeTruthy();
  sponsorA = (await db.query(`INSERT INTO sponsors (name_ar) VALUES ($1) RETURNING id`, [`راعي القرعة أ ${run}`])).rows[0].id;
  sponsorB = (await db.query(`INSERT INTO sponsors (name_ar) VALUES ($1) RETURNING id`, [`راعي القرعة ب ${run}`])).rows[0].id;
  slideId = (await db.query(`INSERT INTO hero_slides (type, title_ar, sponsor_id, status, updated_at) VALUES ('sponsor','شريحة القرعة',$1,'draft', now()) RETURNING id`, [sponsorB])).rows[0].id;
  for (let i = 1; i <= 4; i++) fans.push(await login(`مشجع ${i}`, i % 2 ? '079' : '078'));
  asia = await login('مشجع آسياسيل', '077');
}, 120_000);

afterAll(async () => {
  server?.kill();
  if (drawIds.length) await db.query(`DELETE FROM fan_draws WHERE id = ANY($1)`, [drawIds]);
  if (slideId) await db.query(`DELETE FROM hero_slides WHERE id = $1`, [slideId]);
  await db.query(`DELETE FROM sponsors WHERE id = ANY($1)`, [[sponsorA, sponsorB]]);
  await db.end();
  if (process.env.SHOW_API_LOG) console.log(log);
});

describe('الجلسة 20 — قرعة المشجعين', () => {
  let id = 0;

  it('الإدارة تنشئ قرعة بعشر جوائز من الرعاة وأهداف؛ غير المخوَّل ممنوع، والمسودة لا تظهر', async () => {
    const body = {
      titleAr: 'قرعة مشجعي ساحة', descriptionAr: 'اشترك برقمك', drawAt: future(30),
      operatorOnly: true, operators: ['zain'],
      prizes: prizes.map((p, i) => ({ ...p, sponsorId: i < 3 ? sponsorA : sponsorB })),
      goals: [{ metric: 'entries', target: 4 }, { metric: 'impressions', target: 3, sponsorId: sponsorB }],
    };
    expect((await api('POST', '/admin/draws', body, fans[0].token)).status).toBe(403);
    expect((await api('POST', '/admin/draws', { ...body, drawAt: new Date(Date.now() - 5000).toISOString() }, admin)).body.code).toBe('DRAW_AT_PAST');
    expect((await api('POST', '/admin/draws', { ...body, operators: [] }, admin)).body.code).toBe('DRAW_OPERATORS_REQUIRED');
    expect((await api('POST', '/admin/draws', { ...body, goals: [{ metric: 'clicks', target: 5 }] }, admin)).status).toBe(400);
    const r = await api('POST', '/admin/draws', body, admin);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    id = r.body.id; drawIds.push(id);
    expect(r.body.status).toBe('draft');
    expect(r.body.prizes.map((p: any) => [p.rank, p.tier])).toEqual(prizes.map((_, i) => [i + 1, i === 0 ? 'grand' : i === 1 ? 'silver' : i === 2 ? 'bronze' : 'regular']));
    expect(r.body.prizes[0].label).toBe('الجائزة الكبرى');
    expect(r.body.totalIqd).toBe(5_500_000);
    expect(r.body.operatorsText).toBe('حصرياً لمشتركي زين العراق');
    expect((await api('GET', `/draws/${id}`)).status).toBe(404);
    expect((await api('GET', '/draws')).body.draws.some((d: any) => d.id === id)).toBe(false);
  });

  it('التشغيل يظهرها للجمهور؛ الاشتراك حصري لشبكة زين، ومرة واحدة لكل مشترك', async () => {
    expect((await api('POST', `/admin/draws/${id}/status`, { status: 'open' }, admin)).body.status).toBe('open');
    const pub = await api('GET', '/draws');
    const d = pub.body.draws.find((x: any) => x.id === id);
    expect(d.state).toBe('open');
    expect(d.proof).toBeNull();
    expect(d.prizes.every((p: any) => p.winner === null)).toBe(true);

    expect((await api('POST', `/me/draws/${id}/enter`)).status).toBe(401);
    const st = await api('GET', `/me/draws/${id}`, undefined, asia.token);
    expect([st.body.eligible, st.body.operator]).toEqual([false, 'asiacell']);
    const no = await api('POST', `/me/draws/${id}/enter`, undefined, asia.token);
    expect([no.status, no.body.code]).toEqual([403, 'DRAW_OPERATOR_ONLY']);

    for (const f of fans.slice(0, 3)) {
      const e = await api('POST', `/me/draws/${id}/enter`, undefined, f.token);
      expect([e.status, e.body.entered, e.body.already], JSON.stringify(e.body)).toEqual([200, true, false]);
    }
    const again = await api('POST', `/me/draws/${id}/enter`, undefined, fans[0].token);
    expect(again.body.already).toBe(true);
    expect((await api('GET', `/draws/${id}`)).body.entriesCount).toBe(3);
    const ops = (await api('GET', `/admin/draws/${id}`, undefined, admin)).body.byOperator;
    expect(ops).toEqual([{ operator: 'zain', count: 3 }]);
  });

  it('الإيقاف يمنع الاشتراك والسحب، والاستئناف يعيده', async () => {
    expect((await api('POST', `/admin/draws/${id}/status`, { status: 'paused' }, admin)).body.state).toBe('paused');
    const e = await api('POST', `/me/draws/${id}/enter`, undefined, fans[3].token);
    expect([e.status, e.body.code]).toEqual([409, 'DRAW_PAUSED']);
    // الموعد يحلّ وهي متوقفة: لا سحب
    await db.query(`UPDATE fan_draws SET draw_at = now() - interval '1 minute' WHERE id = $1`, [id]);
    await sleep(2500);
    expect((await api('GET', `/draws/${id}`)).body.status).toBe('paused');
    expect((await api('POST', `/admin/draws/${id}/status`, { status: 'open' }, admin)).body.status).toBe('open');
  });

  it('حلّ الموعد ولم تتحقق أهداف الرعاة ← «بانتظار أهداف الرعاة» ولا تُسحب، و«اسحب الآن» مرفوض', async () => {
    await sleep(2500);
    const d = (await api('GET', `/draws/${id}`)).body;
    expect([d.status, d.state, d.goalsMet]).toEqual(['open', 'waiting_goals', false]);
    expect(d.goals.map((g: any) => [g.metric, g.progress, g.target, g.met])).toEqual([['entries', 3, 4, false], ['impressions', 0, 3, false]]);
    expect((await api('POST', `/admin/draws/${id}/run`, undefined, admin)).body.code).toBe('DRAW_GOALS_NOT_MET');
    // المشترك الرابع يكمل هدف المشتركين؛ هدف الظهور ما زال ناقصاً
    expect((await api('POST', `/me/draws/${id}/enter`, undefined, fans[3].token)).body.entered).toBe(true);
    await sleep(2500);
    expect((await api('GET', `/draws/${id}`)).body.state).toBe('waiting_goals');
  });

  it('تحقق آخر هدف ← تُسحب تلقائياً، والفائزون يطابقون إعادة الحساب من البذرة', async () => {
    const day = new Date().toISOString().slice(0, 10);
    for (let i = 0; i < 3; i++) await db.query(`INSERT INTO slide_events (slide_id, type, device_id, day) VALUES ($1,'impression',$2,$3)`, [slideId, `draw-dev-${run}-${i}`, day]);
    let d: any = null;
    for (let i = 0; i < 20 && d?.status !== 'drawn'; i++) { await sleep(500); d = (await api('GET', `/draws/${id}`)).body; }
    expect(d.status, JSON.stringify(d)).toBe('drawn');
    expect(d.goalsMet).toBe(true);
    expect(d.proof.entriesCount).toBe(4);
    // إعادة الحساب المستقلة من القاعدة
    const entries = (await db.query(`SELECT e.id, u.full_name FROM fan_draw_entries e JOIN users u ON u.id = e.user_id WHERE e.draw_id = $1`, [id])).rows;
    expect(d.proof.entriesHash).toBe(sha(entries.map((e) => e.id).sort((a, b) => a - b).join(',')));
    const order = [...entries].sort((a, b) => (sha(`${d.proof.seed}:${a.id}`) < sha(`${d.proof.seed}:${b.id}`) ? -1 : 1));
    expect(d.prizes.slice(0, 4).map((p: any) => p.winner.name)).toEqual(order.map((e) => e.full_name));
    expect(d.prizes.slice(4).every((p: any) => p.winner === null)).toBe(true);
    expect(d.prizes[0].winner.phone).toMatch(/^07[89]\d•••\d{4}$/);
    expect(d.prizes[0].winner.fullPhone).toBeUndefined();
    // الفائز بالكبرى: إشعار وحالته
    const grand = fans.find((f) => f.name === order[0].full_name)!;
    const my = await api('GET', `/me/draws/${id}`, undefined, grand.token);
    expect([my.body.entered, my.body.won?.rank, my.body.won?.label]).toEqual([true, 1, 'الجائزة الكبرى']);
    const notes = await api('GET', '/me/notifications', undefined, grand.token);
    expect(notes.body.items.some((n: any) => n.data?.drawId === id && n.titleAr.includes('الجائزة الكبرى'))).toBe(true);
    const audit = await db.query(`SELECT payload FROM audit_log WHERE action = 'draw.run' AND entity_id = $1`, [String(id)]);
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].payload.seed).toBe(d.proof.seed);
  });

  it('النتيجة مجمّدة: لا تعديل ولا تشغيل ثانٍ ولا اشتراك بعد السحب، حتى مباشرة في القاعدة', async () => {
    expect((await api('PATCH', `/admin/draws/${id}`, { titleAr: 'تعديل' }, admin)).body.code).toBe('DRAW_DONE');
    expect((await api('POST', `/admin/draws/${id}/status`, { status: 'open' }, admin)).body.code).toBe('DRAW_BAD_TRANSITION');
    expect((await api('DELETE', `/admin/draws/${id}`, undefined, admin)).body.code).toBe('DRAW_DELETE_LIVE');
    expect((await api('POST', `/me/draws/${id}/enter`, undefined, asia.token)).status).toBe(403);
    await expect(db.query(`UPDATE fan_draws SET seed = 'x' WHERE id = $1`, [id])).rejects.toThrow(/FAN_DRAW_LOCKED/);
    await expect(db.query(`UPDATE fan_draw_prizes SET amount_iqd = 1 WHERE draw_id = $1 AND rank = 1`, [id])).rejects.toThrow(/FAN_DRAW_PRIZE_LOCKED/);
    await expect(db.query(`UPDATE fan_draw_prizes SET winner_name = 'غيري' WHERE draw_id = $1 AND rank = 2`, [id])).rejects.toThrow(/FAN_DRAW_PRIZE_LOCKED/);
  });

  it('تسجيل التسليم؛ الإدارة ترى رقم الفائز كاملاً', async () => {
    const det = (await api('GET', `/admin/draws/${id}`, undefined, admin)).body;
    const p1 = det.prizes[0];
    expect(p1.winner.fullPhone).toMatch(/^\+9647[89]\d{8}$/);
    const r = await api('POST', `/admin/draws/prizes/${p1.id}/deliver`, { delivered: true }, admin);
    expect(r.body.prizes[0].winner.deliveredAt).toBeTruthy();
    expect((await api('POST', `/admin/draws/prizes/${det.prizes[9].id}/deliver`, {}, admin)).body.code).toBe('DRAW_NO_WINNER');
  });

  it('«اسحب الآن» لقرعة بلا أهداف، والقرعة العادية (غير الحصرية) يدخلها أي رقم؛ الحذف للمسودة والملغاة فقط', async () => {
    const r = await api('POST', '/admin/draws', { titleAr: 'قرعة سريعة', drawAt: future(60), prizes: prizes.slice(0, 3) }, admin);
    const id2 = r.body.id; drawIds.push(id2);
    expect((await api('POST', `/admin/draws/${id2}/run`, undefined, admin)).body.code).toBe('DRAW_NOT_OPEN');
    await api('POST', `/admin/draws/${id2}/status`, { status: 'open' }, admin);
    expect((await api('POST', `/admin/draws/${id2}/run`, undefined, admin)).body.code).toBe('DRAW_NO_ENTRIES');
    expect((await api('POST', `/me/draws/${id2}/enter`, undefined, asia.token)).body.entered).toBe(true);
    const done = await api('POST', `/admin/draws/${id2}/run`, undefined, admin);
    expect([done.body.status, done.body.prizes[0].winner.name]).toEqual(['drawn', 'مشجع آسياسيل']);
    expect(new Date(done.body.drawAt).getTime()).toBeLessThanOrEqual(Date.now() + 1000);

    const r3 = await api('POST', '/admin/draws', { titleAr: 'قرعة للحذف', drawAt: future(60), prizes: prizes.slice(0, 1) }, admin);
    drawIds.push(r3.body.id);
    expect((await api('DELETE', `/admin/draws/${r3.body.id}`, undefined, admin)).body.deleted).toBe(true);

    const verify = await api('GET', '/admin/audit/verify', undefined, admin);
    expect(verify.body.ok, JSON.stringify(verify.body)).toBe(true);
  });
});
