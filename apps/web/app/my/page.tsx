'use client';
import { useEffect, useState } from 'react';
import { LoginCard, useSessionState } from '@/components/auth';
import { Empty, ListRow, Section, TabHeader } from '@/components/app-ui';
import { MatchCard } from '@/components/cards';
import { api } from '@/lib/client';
import { kickoffDay, kickoffTime } from '@/lib/format';
import type { MatchItem } from '@/lib/api';

interface MyTeam { id: number; nameAr: string; city: string | null; verifiedAt: string | null; _count: { players: number } }
type MyMatch = MatchItem & { disputeDeadline: string | null };

/** فريقي — نفس تبويب «فريقي» في التطبيق: نتائج تنتظر تأكيدك، مباريات أحكمها، فرقي */
export default function MyTeamsPage() {
  const s = useSessionState();
  const [teams, setTeams] = useState<MyTeam[] | null>(null);
  const [matches, setMatches] = useState<{ refereeing: MyMatch[]; pendingConfirmation: MyMatch[] } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!s.me) return;
    api<MyTeam[]>('/me/teams').then(setTeams).catch((e) => { setTeams([]); setError((e as Error).message); });
    api<{ refereeing: MyMatch[]; pendingConfirmation: MyMatch[] }>('/me/matches').then(setMatches).catch(() => setMatches({ refereeing: [], pendingConfirmation: [] }));
  }, [s.me]);

  return (
    <>
      <TabHeader title="فريقي" subtitle="فرقك ومبارياتك ونتائج تنتظرك" />
      {s.loading ? <div className="wrap"><p className="muted">جارٍ التحميل…</p></div>
        : !s.me ? <div className="login-wrap"><LoginCard title="سجّل الدخول لإدارة فريقك" text="الدخول برقم هاتفك ورمز يصلك برسالة." modes={['phone']} onDone={() => void s.reload()} /></div>
        : (
          <>
            {s.me.status === 'pending_guardian' && <div className="wrap"><p className="notice warn">حسابك بانتظار موافقة ولي أمرك. اطلب منه الدخول برقمه والموافقة من «حسابي ← العائلة» في التطبيق.</p></div>}
            {!!matches?.pendingConfirmation.length && (
              <Section title="نتائج تنتظر تأكيدك">
                {matches.pendingConfirmation.map((m) => (
                  <div key={m.id} className="stack" style={{ gap: 6 }}>
                    <MatchCard m={m} showTournament />
                    {m.disputeDeadline && <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>أكّد أو اعترض من التطبيق قبل {kickoffDay(m.disputeDeadline)} {kickoffTime(m.disputeDeadline)}</p>}
                  </div>
                ))}
              </Section>
            )}
            {!!matches?.refereeing.length && (
              <Section title="مباريات أحكمها">
                {matches.refereeing.map((m) => <MatchCard key={m.id} m={m} showTournament withDay />)}
                <p className="muted small" style={{ margin: 0 }}>إدخال النتيجة وتصوير الورقة من تطبيق ساحة.</p>
              </Section>
            )}
            <Section title="فرقي">
              {error && <p className="notice error">{error}</p>}
              {teams === null ? <p className="muted">جارٍ التحميل…</p> : teams.length ? (
                <div className="card list-card">
                  {teams.map((t) => (
                    <ListRow key={t.id} href={`/teams/${t.id}`} icon="team" title={t.nameAr}
                      subtitle={[t.city, `${t._count.players} لاعب`, t.verifiedAt ? 'موثّق' : 'غير موثّق'].filter(Boolean).join(' · ')} />
                  ))}
                </div>
              ) : <Empty icon="team">لا تدير فريقاً بعد. أنشئ فريقك أو انضم لفريق برمز من مديره.</Empty>}
              <div className="btn-row">
                <a href="/app" className="btn btn-primary">أنشئ فريقاً</a>
                <a href="/app" className="btn btn-outline">انضم برمز</a>
              </div>
              <p className="muted small" style={{ margin: 0 }}>إنشاء الفريق وإدارة لاعبيه من تطبيق ساحة.</p>
            </Section>
          </>
        )}
    </>
  );
}
