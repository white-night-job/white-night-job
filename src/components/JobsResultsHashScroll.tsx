"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function scrollToJobsSection() {
  if (window.location.hash !== "#jobs-section") return;
  document.getElementById("jobs-section")?.scrollIntoView({
    block: "start",
  });
}

/** 検索後の #jobs-section へ結果位置まで移動する。Next.js の画面先頭スクロールを打ち消す。 */
export function JobsResultsHashScroll() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();

  useEffect(() => {
    if (pathname !== "/jobs") return;

    scrollToJobsSection();
    const timers = [50, 200, 500].map((delay) =>
      window.setTimeout(scrollToJobsSection, delay),
    );
    window.addEventListener("hashchange", scrollToJobsSection);

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener("hashchange", scrollToJobsSection);
    };
  }, [pathname, searchKey]);

  return null;
}
