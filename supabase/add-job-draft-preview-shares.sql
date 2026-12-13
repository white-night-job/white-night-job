-- 求人下書きプレビュー共有リンク
-- Supabase SQL Editor で実行してください（このファイルは自動実行しません）

create table if not exists public.job_draft_preview_shares (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  job_id uuid references public.jobs (id) on delete set null,
  shop_name text,
  snapshot jsonb not null,
  girl_reviews jsonb not null default '[]'::jsonb,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists job_draft_preview_shares_token_uidx
  on public.job_draft_preview_shares (token);

create index if not exists job_draft_preview_shares_job_id_idx
  on public.job_draft_preview_shares (job_id);

create index if not exists job_draft_preview_shares_expires_at_idx
  on public.job_draft_preview_shares (expires_at desc);

alter table public.job_draft_preview_shares enable row level security;

drop policy if exists "job_draft_preview_shares_no_public_access"
  on public.job_draft_preview_shares;
create policy "job_draft_preview_shares_no_public_access"
on public.job_draft_preview_shares
for all
to anon, authenticated
using (false)
with check (false);

comment on table public.job_draft_preview_shares is
  '管理者発行の下書きプレビュー共有。発行時点のスナップショットを保持し、トークンで閲覧';
comment on column public.job_draft_preview_shares.token is
  '推測困難な共有トークン（URL用）';
comment on column public.job_draft_preview_shares.snapshot is
  '発行時点の求人プレビュー JSON（Job）';
comment on column public.job_draft_preview_shares.girl_reviews is
  '発行時点の口コミ JSON 配列';
comment on column public.job_draft_preview_shares.revoked_at is
  '無効化日時。設定後は閲覧不可';

notify pgrst, 'reload schema';
