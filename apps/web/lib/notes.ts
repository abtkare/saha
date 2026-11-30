/** الإشعارات في الموقع: النوع والرابط الداخلي من بيانات الإشعار (مشترك بين صفحة الإشعارات والإشعارات المنسدلة) */
export interface Note { id: number; titleAr: string; bodyAr: string; data: Record<string, unknown> | null; readAt: string | null; createdAt: string }

export function pathOf(d: Note['data']): string | null {
  if (!d) return null;
  const n = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : null);
  if (typeof d.path === 'string' && d.path.startsWith('/')) return d.path;
  if (n('sponsorRequestId')) return '/sponsor/portal';
  if (n('drawId')) return '/draw';
  if (n('prizeId')) return '/prizes/mine';
  if (n('matchId')) return `/matches/${n('matchId')}`;
  if (typeof d.tournamentSlug === 'string') return `/tournaments/${d.tournamentSlug}`;
  if (n('tournamentId')) return `/tournaments/${n('tournamentId')}`;
  if (n('teamId')) return `/teams/${n('teamId')}`;
  return null;
}
