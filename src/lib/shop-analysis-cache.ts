import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 分析結果の永続キャッシュ（Supabase `shop_analysis_cache`）。
 * サーバーレスではメモリキャッシュがインスタンスごとに失われるため、
 * 再訪問時に即表示できるよう DB にも保存する。
 *
 * テーブル未作成・一時エラー時は黙って無効化し、メモリキャッシュのみで動作する
 * （無効化中はDBへ問い合わせないため、追加の遅延は発生しない）。
 */

export type AnalysisCacheKind = "improvement-report" | "main-image";

export type AnalysisCacheEntry<T> = {
  payload: T;
  contentVersion: string;
  generatedAt: number;
};

const DISABLE_MS = 5 * 60 * 1000;
let disabledUntil = 0;

function isDisabled(): boolean {
  return Date.now() < disabledUntil;
}

function disable(reason: unknown): void {
  disabledUntil = Date.now() + DISABLE_MS;
  console.warn("[shop-analysis-cache] disabled for 5 min", reason);
}

export async function readAnalysisCache<T>(
  supabase: SupabaseClient,
  jobId: string,
  kind: AnalysisCacheKind,
  scope: string,
): Promise<AnalysisCacheEntry<T> | null> {
  if (isDisabled()) return null;
  try {
    const { data, error } = await supabase
      .from("shop_analysis_cache")
      .select("payload, content_version, generated_at")
      .eq("job_id", jobId)
      .eq("kind", kind)
      .eq("scope", scope)
      .maybeSingle();
    if (error) {
      disable(error.message);
      return null;
    }
    if (!data) return null;
    return {
      payload: data.payload as T,
      contentVersion: String(data.content_version ?? ""),
      generatedAt: new Date(String(data.generated_at)).getTime(),
    };
  } catch (error) {
    disable(error);
    return null;
  }
}

export async function writeAnalysisCache<T>(
  supabase: SupabaseClient,
  jobId: string,
  kind: AnalysisCacheKind,
  scope: string,
  contentVersion: string,
  payload: T,
): Promise<void> {
  if (isDisabled()) return;
  try {
    const { error } = await supabase.from("shop_analysis_cache").upsert(
      {
        job_id: jobId,
        kind,
        scope,
        content_version: contentVersion,
        payload,
        generated_at: new Date().toISOString(),
      },
      { onConflict: "job_id,kind,scope" },
    );
    if (error) disable(error.message);
  } catch (error) {
    disable(error);
  }
}
