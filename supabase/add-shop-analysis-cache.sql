-- 店舗ダッシュボードの分析結果キャッシュ
-- Supabase SQL Editor で実行してください（このファイルは自動実行しません）
--
-- 目的:
--  ・改善レポート（kind = 'improvement-report'）を保存し、再訪問時にすぐ表示する
--  ・メイン画像のAI評価（kind = 'main-image'）を保存し、同じ画像で再評価しない
-- テーブル未作成でもアプリは動作します（メモリキャッシュのみになり、速度改善の効果が小さくなります）。

create table if not exists public.shop_analysis_cache (
  job_id uuid not null references public.jobs (id) on delete cascade,
  kind text not null,
  scope text not null default 'default',
  content_version text not null default '',
  payload jsonb not null,
  generated_at timestamptz not null default now(),
  primary key (job_id, kind, scope)
);

create index if not exists shop_analysis_cache_generated_at_idx
  on public.shop_analysis_cache (generated_at desc);

alter table public.shop_analysis_cache enable row level security;

drop policy if exists "shop_analysis_cache_no_public_access"
  on public.shop_analysis_cache;
create policy "shop_analysis_cache_no_public_access"
on public.shop_analysis_cache
for all
to anon, authenticated
using (false)
with check (false);

comment on table public.shop_analysis_cache is
  '店舗ダッシュボードの分析結果キャッシュ（サーバー専用・service role のみ）';
comment on column public.shop_analysis_cache.kind is
  'improvement-report / main-image';
comment on column public.shop_analysis_cache.scope is
  'improvement-report は「年月:プラン」、main-image は default';
comment on column public.shop_analysis_cache.content_version is
  '求人・口コミの更新時刻など、分析対象の版。変わると再分析する';

notify pgrst, 'reload schema';
