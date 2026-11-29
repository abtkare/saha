import type { Metadata } from 'next';
import { apiGet, type NewsItem } from '@/lib/api';
import { NewsCard } from '@/components/cards';
import { Empty, TabHeader } from '@/components/app-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'الأخبار' };

/** الأخبار — نفس تبويب «الأخبار» في التطبيق */
export default async function NewsPage() {
  const news = await apiGet<NewsItem[]>('/news?limit=50');
  return (
    <>
      <TabHeader title="الأخبار" subtitle="أخبار البطولات والفرق" />
      <div className="wrap stack" style={{ paddingTop: 8 }}>
        {news === null ? <Empty icon="news">تعذّر تحميل الأخبار الآن. حاول بعد قليل.</Empty>
          : news.length === 0 ? <Empty icon="news">لا أخبار بعد.</Empty>
          : news.map((n) => <NewsCard key={n.id} n={n} />)}
      </div>
    </>
  );
}
