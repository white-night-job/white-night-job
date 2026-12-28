"use client";

import { memo } from "react";
import type { Job } from "@/types/job";
import { JobCard } from "./JobCard";

type JobListProps = {
  jobs: Job[];
  ready: boolean;
  error: string;
};

/** 検索フォームの操作では再描画せず、結果が変わったときだけ描画する。 */
export const JobList = memo(function JobList({
  jobs,
  ready,
  error,
}: JobListProps) {
  if (!ready) {
    return (
      <div className="jobs-list-grid grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[1, 2].map((i) => (
          <div key={i} className="h-40 min-w-0 animate-pulse rounded-2xl border border-gold/20 bg-white" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white py-12 text-center">
        <p className="text-red-600">{error}</p>
        <p className="mt-1 text-sm text-muted">Supabaseの環境変数とテーブル設定を確認してください。</p>
      </div>
    );
  }

  if (jobs.length === 0) {
    return (
      <div className="rounded-2xl border border-gold/20 bg-white py-12 text-center">
        <p className="text-muted">該当する求人がありません。</p>
        <p className="mt-1 text-sm text-muted">地区・職種の条件を変えてお試しください。</p>
      </div>
    );
  }

  return (
    <div className="jobs-list-grid grid grid-cols-1 gap-4 sm:grid-cols-2">
      {jobs.map((job) => (
        <JobCard key={job.id} job={job} imageLoading="lazy" />
      ))}
    </div>
  );
});
