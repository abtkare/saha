import { RESULT_STATUS_LABELS, TOURNAMENT_KIND_LABELS, TOURNAMENT_FORMAT_LABELS, kickoffCountdown, matchDayWord, matchRoundLabel, matchWinner } from '@saha/shared';
import type { MatchItem, StandingRow, TeamRef, TournamentSummary, NewsItem, Zone } from '@/lib/api';
import { initial, kickoffDay, kickoffTime, relativeTime, scoreText, signed, tournamentProgress } from '@/lib/format';
import { Trophy } from './mark';
import { Icon } from './icons';

/**
 * بطاقة المباراة (الجلسة 23) — نفس MatchCard في التطبيق، بشكلين:
 * • المجدولة «تذكرة المباراة»: اليوم والساعة بخط كبير بين الشعارين، وعدّ تنازلي (ذهبي قبل ساعة، أحمر نابض إن كانت جارية)،
 *   والملعب في كعب التذكرة بعد خط مثقّب.
 * • المنتهية «لوحة النتيجة»: النتيجة في لوحة ليلية بأرقام منفصلة، الفائز بارز بشارة ذهبية والخاسر باهت، وركلات الترجيح وحالة النتيجة.
 */
export function MatchCard({ m, tournamentName, withDay = false, showTournament = false }: { m: MatchItem; tournamentName?: string; withDay?: boolean; showTournament?: boolean }) {
  const top = tournamentName ?? (showTournament ? m.tournament?.nameAr : undefined);
  const round = matchRoundLabel(m);
  const played = m.resultStatus !== 'scheduled' && m.homeScore !== null && m.awayScore !== null;
  const label = `${m.homeTeam.nameAr} ${scoreText(m)} ${m.awayTeam.nameAr}، ${RESULT_STATUS_LABELS[m.resultStatus]}`;
  const head = (top || round) && (
    <span className="mc-head">
      {top && <span className="mc-tour">{top}</span>}
      {round && <span className="mc-round">{round}</span>}
    </span>
  );

  if (played) {
    const win = matchWinner(m);
    const pens = m.homePens != null && m.awayPens != null;
    const side = (team: TeamRef, s: 'home' | 'away') => (
      <span className={`mc-team${win === s ? ' win' : win && win !== 'draw' ? ' lose' : ''}`}>
        <span className="mc-crest"><Crest team={team} size="lg" />{win === s && <i className="mc-crown" aria-hidden><Icon name="trophy" size={11} /></i>}</span>
        <b>{team.nameAr}</b>
        {win === s && <small className="mc-tag">الفائز</small>}
      </span>
    );
    return (
      <a href={`/matches/${m.id}`} className={`card mc mc-res r-${m.resultStatus}`} aria-label={label}>
        {head}
        <span className="mc-body">
          {side(m.homeTeam, 'home')}
          <span className="mc-mid">
            <span className="mc-board">
              <b className={`num${win === 'home' ? ' hi' : ''}`}>{m.homeScore}</b>
              <i>:</i>
              <b className={`num${win === 'away' ? ' hi' : ''}`}>{m.awayScore}</b>
            </span>
            {pens ? <span className="mc-pens">ترجيح <span className="num">{m.homePens} – {m.awayPens}</span></span>
              : win === 'draw' ? <span className="mc-pens">تعادل</span> : null}
          </span>
          {side(m.awayTeam, 'away')}
        </span>
        <span className="mc-foot">
          <span className={`badge sm s-${m.resultStatus}`}>{m.resultStatus === 'final' ? 'انتهت · نهائية' : RESULT_STATUS_LABELS[m.resultStatus]}</span>
          <span className="mc-meta">
            <span>{withDay || !showTournament ? kickoffDay(m.kickoffAt) : (matchDayWord(m.kickoffAt) ?? kickoffDay(m.kickoffAt))}</span>
            {m.venue && <span><Icon name="pin" size={13} />{m.venue}</span>}
          </span>
        </span>
      </a>
    );
  }

  const live = !!m.liveText;
  const cd = kickoffCountdown(m.kickoffAt);
  const dayWord = matchDayWord(m.kickoffAt);
  return (
    <a href={`/matches/${m.id}`} className={`card mc mc-fx${live ? ' live' : cd?.soon ? ' soon' : ''}`} aria-label={label}>
      {head}
      <span className="mc-body">
        <span className="mc-team"><span className="mc-crest"><Crest team={m.homeTeam} size="lg" /></span><b>{m.homeTeam.nameAr}</b></span>
        <span className="mc-mid">
          <span className="mc-day">{m.kickoffAt ? (dayWord ?? kickoffDay(m.kickoffAt)) : 'الموعد لاحقاً'}</span>
          <span className="mc-time num">{kickoffTime(m.kickoffAt)}</span>
          {live ? <span className="mc-live"><i aria-hidden />مباشر</span>
            : cd ? <span className="mc-count" suppressHydrationWarning><Icon name="clock" size={12} />{cd.started ? 'بانتظار النتيجة' : cd.label}</span>
            : null}
        </span>
        <span className="mc-team"><span className="mc-crest"><Crest team={m.awayTeam} size="lg" /></span><b>{m.awayTeam.nameAr}</b></span>
      </span>
      <span className="mc-foot">
        {live ? <span className="mc-livetext">{m.liveText}</span> : (
          <span className="mc-meta">
            {withDay && dayWord && <span>{kickoffDay(m.kickoffAt)}</span>}
            <span><Icon name="pin" size={13} />{m.venue ?? 'الملعب يُعلن لاحقاً'}</span>
          </span>
        )}
        <span className="mc-cta">التفاصيل</span>
      </span>
    </a>
  );
}

/** بطاقة «مباراة اليوم» في الهيرو — .card.live من المعاينة */
export function LiveCard({ m, label }: { m: MatchItem; label: string }) {
  const status = m.resultStatus === 'scheduled' ? RESULT_STATUS_LABELS.scheduled : `نتيجة ${RESULT_STATUS_LABELS[m.resultStatus]}`;
  return (
    <article className="card live">
      <div className="between"><span className="muted">{label} · {m.tournament?.nameAr}</span><span className={`badge s-${m.resultStatus}`}>{status}</span></div>
      <div className="vs">
        <div className="team"><Crest team={m.homeTeam} size="lg" /><b>{m.homeTeam.nameAr}</b></div>
        <span className="num score-lg">{scoreText(m)}</span>
        <div className="team"><Crest team={m.awayTeam} size="lg" /><b>{m.awayTeam.nameAr}</b></div>
      </div>
      <div className="meta">{m.venue && <span>{m.venue}</span>}<span className="num">{kickoffTime(m.kickoffAt)}</span></div>
      <a href={`/matches/${m.id}`} className="more">تفاصيل المباراة</a>
    </article>
  );
}

/** بطاقة البطولة — نفس TourCard في التطبيق: أيقونة الكأس ونوع النظام، الاسم، المدينة والفرق والنوع، وشريط التقدّم */
export function TourCard({ t }: { t: TournamentSummary }) {
  const { pct, label } = tournamentProgress(t);
  const teams = t.status === 'registration' && t.maxTeams ? t.maxTeams : t._count.registrations;
  return (
    <a href={`/tournaments/${t.slug}`} className="card tour">
      <span className="tour-top"><span className="ico"><Trophy /></span><span className="kind">{TOURNAMENT_FORMAT_LABELS[t.format]}</span></span>
      <span className="tour-name"><h3>{t.nameAr}</h3><span className="muted">{[t.city, `${teams} فرق`, TOURNAMENT_KIND_LABELS[t.kind]].filter(Boolean).join(' · ')}</span></span>
      <span className="progress"><i style={{ width: `${pct}%` }} /></span>
      <span className="muted tour-label">{label}</span>
    </a>
  );
}

/** شعار الفريق: صورته إن رفعها منشئ الفريق، وإلا الحرف الأول (.crest) */
export function Crest({ team, size }: { team: TeamRef; size?: 'sm' | 'lg' | 'xl' }) {
  const cls = `crest${size ? ` ${size}` : ''}`;
  return team.logoUrl
    ? <span className={`${cls} has-img`}><img src={team.logoUrl} alt={`شعار ${team.nameAr}`} loading="lazy" /></span>
    : <span className={cls}>{initial(team.nameAr)}</span>;
}

/** الفريق في صف الجدول: الشعار وعليه صورة صاحب الفريق/المؤثر بحد ذهبي، ثم الاسم واسم صاحبه */
export function TeamCell({ team }: { team: TeamRef }) {
  return (
    <a href={`/teams/${team.id}`} className="plain team-cell">
      <span className="crest-wrap">
        <Crest team={team} size="sm" />
        {team.ownerPhotoUrl && <img className="owner-badge" src={team.ownerPhotoUrl} alt={team.ownerName ? `صورة ${team.ownerName}` : ''} loading="lazy" />}
      </span>
      <span className="team-cell-name"><b>{team.nameAr}</b>{team.ownerName && <small className="muted">{team.ownerName}</small>}</span>
    </a>
  );
}

/** جدول الترتيب — .table من المعاينة. full = كل الأعمدة (صفحة البطولة). zone: منطقة التأهل (الجلسة 12) */
export function StandingsTable({ rows, full = false }: { rows: (StandingRow & { zone?: Zone })[]; full?: boolean }) {
  return (
    <div className="card flush scroll-x">
      <table className="table">
        <thead>
          <tr>
            <th>#</th><th>الفريق</th><th>لعب</th>
            {full && <><th>فاز</th><th>تعادل</th><th>خسر</th></>}
            <th>الفارق</th><th>النقاط</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={full ? 8 : 5} className="muted">لم تُعتمد فرق بعد.</td></tr>}
          {rows.map((r, i) => {
            const zone = r.zone !== undefined ? r.zone : i === 0 && r.points > 0 ? 'leader' : null;
            return (
              <tr key={r.team.id} className={zone === 'leader' ? 'first' : zone === 'qualify' ? 'qualify' : undefined}>
                <td className="num">{r.position}</td>
                <td><TeamCell team={r.team} /></td>
                <td className="num">{r.played}</td>
                {full && <><td className="num">{r.won}</td><td className="num">{r.drawn}</td><td className="num">{r.lost}</td></>}
                <td className="num">{signed(r.goalDiff)}</td>
                <td className="num pts">{r.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** الخبر — نفس NewsRow في التطبيق: صورة 84×84 والعنوان والوقت */
export function NewsCard({ n }: { n: NewsItem }) {
  return (
    <a href={`/news/${n.slug}`} className="card news">
      <span className="thumb">{n.coverUrl ? <img src={n.coverUrl} alt="" loading="lazy" /> : <Icon name="news" size={28} />}</span>
      <span className="body"><b>{n.titleAr}</b><span className="muted">{relativeTime(n.publishedAt)}</span></span>
    </a>
  );
}

export function EmptyCard({ children }: { children: React.ReactNode }) {
  return <div className="card empty-card">{children}</div>;
}
