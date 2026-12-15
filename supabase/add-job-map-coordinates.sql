-- 求人詳細地図用の座標キャッシュ（既存データ非破壊・nullable）
-- Supabase SQL Editor で実行してください。
--
-- 目的:
--   ページ表示のたびに住所→緯度経度変換しない
--   既存店舗は初回解決時または住所保存時に座標を埋める

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS map_lat double precision;

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS map_lng double precision;

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS map_place_id text;

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS map_geocoded_address text;

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS map_geocoded_at timestamptz;

COMMENT ON COLUMN public.jobs.map_lat IS '地図表示用緯度（キャッシュ）';
COMMENT ON COLUMN public.jobs.map_lng IS '地図表示用経度（キャッシュ）';
COMMENT ON COLUMN public.jobs.map_place_id IS 'Google Place ID（任意）';
COMMENT ON COLUMN public.jobs.map_geocoded_address IS '座標算出に使った住所（住所変更検知用）';
COMMENT ON COLUMN public.jobs.map_geocoded_at IS '座標キャッシュ更新日時';
