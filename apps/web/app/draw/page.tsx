import type { Metadata } from 'next';
import { apiGet, type DrawView } from '@/lib/api';
import { DrawScreen } from '@/components/draw/screen';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'قرعة المشجعين — ساحة' };

/** صفحة قرعة المشجعين المستقلة (رابط للمشاركة وللإشعارات) */
export default async function DrawPage() {
  const r = await apiGet<{ draws: DrawView[] }>('/draws');
  return <section className="dr-page"><DrawScreen initial={r?.draws ?? []} /></section>;
}
