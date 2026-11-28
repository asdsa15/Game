import type { Db } from '../db.ts';

export interface AdminStats {
  users: number;
  active30d: number;
  runs: number;
  verifiedRuns: number;
  starts: number;
  funnel: { step: string; count: number }[];
  endings: { ending: string; count: number }[];
  note: string;
}

export async function adminStats(db: Db): Promise<AdminStats> {
  const [counts, endings, funnel] = await Promise.all([
    db.query<{
      users: string;
      active30d: string;
      runs: string;
      verified_runs: string;
      starts: string;
    }>(
      `select
         (select count(*) from users) as users,
         (select count(distinct user_id) from saves where updated_at >= now() - interval '30 days') as active30d,
         (select count(*) from runs) as runs,
         (select count(*) from runs where verified) as verified_runs,
         (select count(*) from analytics_events where event = 'start') as starts`,
    ),
    db.query<{ ending: string; count: string }>(
      'select ending, count(*) as count from runs group by ending order by count desc, ending asc',
    ),
    db.query<{ step: string; count: string }>(
      "select step, count(*) as count from analytics_events where event = 'funnel' group by step order by step asc",
    ),
  ]);
  const row = counts.rows[0];
  return {
    users: Number(row?.users ?? 0),
    active30d: Number(row?.active30d ?? 0),
    runs: Number(row?.runs ?? 0),
    verifiedRuns: Number(row?.verified_runs ?? 0),
    starts: Number(row?.starts ?? 0),
    funnel: funnel.rows.map((item) => ({ step: item.step, count: Number(item.count) })),
    endings: endings.rows.map((item) => ({ ending: item.ending, count: Number(item.count) })),
    note: '活跃按近 30 天云存档写入统计；开局与卡点仅统计已登录玩家的匿名事件，不记录命令文本，游客不纳入漏斗。',
  };
}
