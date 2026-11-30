'use client';
import { useState } from 'react';
import { ConfirmButton, Field, Loading, Note, PageHead, num, text, useAction, useLoad, when } from '@/components/admin/kit';
import { api, uploadImage } from '@/lib/client';
import { BUBBLE_AUDIENCE_LABELS, BUBBLE_RULES, BUBBLE_SHOW_MS, type BubbleAudience } from '@saha/shared';
import { BubblePreview } from '@/components/sponsor-banners';

interface Stats { bubbleViews: number; bubbleReach: number; bubbleClicks: number; bubbleDismiss: number; slideViews: number; slideClicks: number }
const pct = (a: number, b: number) => (a ? Math.round((b / a) * 1000) / 10 : 0);

interface Banner { id: number; labelAr: string; imageUrl: string; linkUrl: string | null; isActive: boolean; sortOrder: number; updatedAt: string; sponsor: { id: number; nameAr: string } | null; stats?: Stats }
interface Sponsor { id: number; nameAr: string }

/** الراعي الدائم: لوحة ثابتة في الرئيسية وصفحة البطولة (الموقع والتطبيق) — تغيير الصورة والرابط والظهور */
export default function Banners() {
  const list = useLoad<Banner[]>('/admin/banners');
  const sponsors = useLoad<Sponsor[]>('/admin/sponsors');
  const act = useAction();
  const [edit, setEdit] = useState<Banner | 'new' | null>(null);
  const [preview, setPreview] = useState<Banner | null>(null);
  const cur = edit === 'new' ? null : edit;

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await act.run(async () => {
      const file = f.get('image') as File | null;
      if (!cur && !(file && file.size > 0)) throw new Error('اختر صورة اللوحة.');
      const img = file && file.size > 0 ? await uploadImage(file, 'content') : null;
      const sponsorId = num(f.get('sponsorId'));
      const body: Record<string, unknown> = {
        labelAr: text(f.get('labelAr')),
        linkUrl: text(f.get('linkUrl')) ?? null,
        sponsorId: sponsorId ?? null,
        sortOrder: num(f.get('sortOrder')) ?? 0,
        isActive: f.get('isActive') === 'on',
        ...(img ? { imageMediaId: img.id } : {}),
      };
      if (cur) await api(`/admin/banners/${cur.id}`, { method: 'PATCH', body });
      else await api('/admin/banners', { body });
      await list.reload();
    }, 'حُفظت اللوحة. تظهر في الموقع والتطبيق خلال دقيقة.');
    if (ok) setEdit(null);
  }

  async function toggle(b: Banner) {
    await act.run(async () => { await api(`/admin/banners/${b.id}`, { method: 'PATCH', body: { isActive: !b.isActive } }); await list.reload(); }, b.isActive ? 'أُخفيت اللوحة.' : 'تظهر اللوحة الآن.');
  }

  async function remove(b: Banner) {
    await act.run(async () => { await api(`/admin/banners/${b.id}`, { method: 'DELETE' }); await list.reload(); }, 'حُذفت اللوحة.');
  }

  return (
    <>
      <PageHead title="الراعي الدائم" text="يظهر بطريقتين في الموقع والتطبيق: شريحة ثابتة في الهيرو سلايدر دائماً، وفقاعة في منتصف الشاشة 5 ثوانٍ بحدود تمنع إزعاج المشاهد. لتغيير الصورة: «تعديل» ← اختر صورة جديدة ← حفظ.">
        <button type="button" className="btn btn-primary" onClick={() => setEdit(edit ? null : 'new')}>{edit ? 'إغلاق' : 'لوحة جديدة'}</button>
      </PageHead>
      <Note note={act.note} />
      {preview && <BubblePreview banner={preview} onDone={() => setPreview(null)} />}
      <details className="card form-card">
        <summary><b>متى تظهر الفقاعة ولمن؟</b></summary>
        <ul className="muted">
          <li>في الرئيسية وصفحة البطولة وصفحة المباراة فقط — لا في الإدخال واللوحة والدخول.</li>
          <li>بعد شاشة البداية واستقرار الصفحة ثانيتين، ولا فوق إشعار منسدل. تبقى كاملة {BUBBLE_SHOW_MS / 1000} ثوانٍ، والنقر يفتح الرابط و✕ يخفيها.</li>
          <li>مرة واحدة في كل جلسة (غياب 30 دقيقة = جلسة جديدة)، والحد اليومي لكل جهاز لكل الرعاة معاً:</li>
          {(Object.keys(BUBBLE_RULES) as BubbleAudience[]).map((a) => (
            <li key={a}>{BUBBLE_AUDIENCE_LABELS[a]}: <span className="num">{BUBBLE_RULES[a].perDay}</span> يومياً{BUBBLE_RULES[a].gapMin ? <> بفاصل <span className="num">{BUBBLE_RULES[a].gapMin}</span> دقيقة</> : null}{a === 'staff' ? ' (لا تُحسب في أرقام الراعي)' : ''}.</li>
          ))}
          <li>من يغلقها بـ ✕ ثلاث مرات متتالية يراها مرة واحدة يومياً لأسبوع. إن تعدد الرعاة: الأقل ظهوراً للجهاز اليوم أولاً.</li>
        </ul>
      </details>
      {edit && (
        <form key={cur?.id ?? 'new'} className="card form-card grid-form" onSubmit={save}>
          {cur && <div className="wide"><img src={cur.imageUrl} alt={cur.labelAr} className="banner-preview" /></div>}
          <Field label={cur ? 'تغيير الصورة' : 'الصورة'} hint="JPEG أو PNG أو WebP حتى 5MB. المقاس الأنسب 1600×900 (16:9)." wide>
            <input name="image" type="file" accept="image/jpeg,image/png,image/webp" required={!cur} />
          </Field>
          <Field label="الوصف" hint="يقرؤه قارئ الشاشة، مثل: الراعي الماسي — اسم الجهة"><input name="labelAr" required minLength={2} maxLength={60} defaultValue={cur?.labelAr ?? 'الراعي الماسي'} /></Field>
          <Field label="الرابط عند النقر" hint="يبدأ بـ https:// (اتركه فارغاً لصورة بلا رابط)"><input name="linkUrl" dir="ltr" defaultValue={cur?.linkUrl ?? ''} /></Field>
          <Field label="الراعي">
            <select name="sponsorId" defaultValue={cur?.sponsor?.id ?? ''}>
              <option value="">— بلا ربط —</option>
              {sponsors.data?.map((s) => <option key={s.id} value={s.id}>{s.nameAr}</option>)}
            </select>
          </Field>
          <Field label="الترتيب" hint="الأصغر يظهر أولاً"><input name="sortOrder" type="number" min={0} max={99} inputMode="numeric" defaultValue={cur?.sortOrder ?? 0} /></Field>
          <label className="check"><input type="checkbox" name="isActive" defaultChecked={cur?.isActive ?? true} /> تظهر الآن</label>
          <div className="row wide"><button className="btn btn-primary" disabled={act.busy}>{act.busy ? 'جارٍ الحفظ…' : 'حفظ'}</button></div>
        </form>
      )}
      <Loading error={list.error} loading={list.loading} />
      {list.data?.length === 0 && <div className="card empty-card">لا لوحات بعد. أضف «لوحة جديدة».</div>}
      <div className="grid g300">
        {list.data?.map((b) => (
          <article key={b.id} className="card form-card">
            <img src={b.imageUrl} alt={b.labelAr} className="banner-preview" />
            <div className="between"><b>{b.labelAr}</b><span className={`badge ${b.isActive ? 's-confirmed' : 's-final'}`}>{b.isActive ? 'ظاهرة' : 'مخفية'}</span></div>
            {b.sponsor && <span className="muted">الراعي: {b.sponsor.nameAr}</span>}
            {b.linkUrl && <a href={b.linkUrl} dir="ltr" className="muted" target="_blank" rel="noopener noreferrer">{b.linkUrl}</a>}
            <span className="muted">آخر تعديل: {when(b.updatedAt)} · الترتيب <span className="num">{b.sortOrder}</span></span>
            {b.stats && (
              <span className="muted">آخر 30 يوماً — الفقاعة: <span className="num">{b.stats.bubbleViews}</span> ظهور لـ <span className="num">{b.stats.bubbleReach}</span> جهاز، <span className="num">{b.stats.bubbleClicks}</span> نقرة (<span className="num">{pct(b.stats.bubbleViews, b.stats.bubbleClicks)}</span>%)، <span className="num">{b.stats.bubbleDismiss}</span> إغلاق · الشريحة: <span className="num">{b.stats.slideViews}</span> ظهور، <span className="num">{b.stats.slideClicks}</span> نقرة</span>
            )}
            <div className="row">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => { setEdit(b); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>تعديل / تغيير الصورة</button>
              <button type="button" className="btn btn-sm" onClick={() => setPreview(b)}>معاينة الفقاعة</button>
              <button type="button" className="btn btn-sm" disabled={act.busy} onClick={() => void toggle(b)}>{b.isActive ? 'إخفاء' : 'إظهار'}</button>
              <ConfirmButton disabled={act.busy} confirm="حذف هذه اللوحة نهائياً؟ (للإيقاف المؤقت استخدم «إخفاء»)" onClick={() => void remove(b)}>حذف</ConfirmButton>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
