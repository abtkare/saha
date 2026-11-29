'use client';
import { LoginCard, useSessionState } from '@/components/auth';
import { ListRow, Section, TabHeader } from '@/components/app-ui';
import { Icon } from '@/components/icons';
import { ThemeToggle } from '@/components/theme-toggle';

/** حسابي — نفس تبويب «حسابي» في التطبيق: الحساب، الجوائز، الرعاية، المظهر، عن ساحة */
export default function AccountPage() {
  const s = useSessionState();
  return (
    <>
      <TabHeader title="حسابي" />
      {s.loading ? <div className="wrap"><p className="muted">جارٍ التحميل…</p></div>
        : !s.me ? <div className="login-wrap"><LoginCard title="سجّل الدخول" text="الدخول برقم هاتفك ورمز يصلك برسالة." modes={['phone']} onDone={() => void s.reload()} /></div>
        : (
          <Section>
            <div className="card">
              <div className="acct-head">
                <span className="acct-ava"><Icon name="user" size={28} /></span>
                <span><b>{s.me.fullName}</b><small dir="ltr" style={{ textAlign: 'right' }}>{s.me.phone ?? s.me.email ?? ''}</small></span>
              </div>
              {s.me.roles.length > 0 && <div className="chip-row" style={{ padding: '0 16px 16px' }}>{s.me.roles.map((r, i) => <span key={i} className="chip">{r.label}</span>)}</div>}
            </div>
          </Section>
        )}

      <Section title="الجوائز">
        <div className="card list-card">
          <ListRow href="/prizes/mine" icon="gift" title="جوائزي" subtitle="جوائزك وتأكيد استلامها" />
          <ListRow href="/prizes" icon="trophy" title="سجل الجوائز" subtitle="أرشيف جوائز البطولات" />
        </div>
      </Section>

      <Section title="الرعاية">
        <div className="card list-card">
          <ListRow href="/sponsor/request" icon="flag" title="اطلب رعاية حدث" subtitle="ارعَ بطولة أو مباراة" />
          <ListRow href="/sponsor" icon="shield" title="كن راعياً" subtitle="اجعل علامتك حاضرة أمام كل جمهور" />
          <ListRow href="/sponsor/portal" icon="info" title="بوابة الرعاة" subtitle="تقارير الظهور والنقرات" />
        </div>
      </Section>

      <Section title="المظهر">
        <div className="card list-card">
          <div className="list-row"><Icon name="moon" size={22} className="lr-ic" /><span className="lr-txt"><b>الوضع الداكن</b><small>يُحفظ اختيارك في هذا المتصفح</small></span><ThemeToggle /></div>
        </div>
      </Section>

      <Section title="ساحة">
        <div className="card list-card">
          <ListRow href="/app" icon="phone" title="تطبيق ساحة" subtitle="إدارة الفريق وتأكيد النتائج" />
          <ListRow href="/terms" icon="info" title="الشروط" />
          <ListRow href="/privacy" icon="shield" title="الخصوصية" />
          <ListRow href="/contact" icon="bell" title="اتصل بنا" />
          <ListRow href="/admin" icon="whistle" title="لوحة الإدارة" />
        </div>
      </Section>

      {s.me && (
        <Section>
          <div className="card list-card">
            <ListRow icon="logout" title="تسجيل الخروج" danger onClick={() => void s.signOut()} />
          </div>
        </Section>
      )}
      <p className="muted small" style={{ textAlign: 'center', marginTop: 24 }}>جمعية الميثاق الأعظم · نسخة تجريبية</p>
    </>
  );
}
