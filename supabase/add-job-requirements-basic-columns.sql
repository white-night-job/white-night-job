-- 募集要項の基本情報カラム追加（既存データ非破壊・nullable）
-- Supabase SQL Editor で実行してください。
--
-- 既存フィールドを共通利用するもの（カラム追加なし）:
--   職種 = job_type
--   応募資格 = requirements
--   給与 = salary / regular_hourly_pay / trial_hourly_pay
--   勤務時間 = work_hours / business_hours
--   待遇タグ = benefits / other_benefits

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS employment_type text;

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS transportation_allowance text;

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS work_days text;

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS holidays text;

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS job_duties text;

COMMENT ON COLUMN public.jobs.employment_type IS '雇用形態（表示用テキスト）';
COMMENT ON COLUMN public.jobs.transportation_allowance IS '交通費（表示用テキスト）';
COMMENT ON COLUMN public.jobs.work_days IS '勤務日（表示用テキスト）';
COMMENT ON COLUMN public.jobs.holidays IS '休日（表示用テキスト）';
COMMENT ON COLUMN public.jobs.job_duties IS '仕事内容（表示用テキスト）';
