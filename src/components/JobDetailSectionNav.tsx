"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type JobDetailNavItem = {
  id: string;
  label: string;
};

type JobDetailSectionNavProps = {
  items: JobDetailNavItem[];
  /** 遅延表示セクションの出現時に監視を張り直す */
  observeKey?: string | number | boolean;
  onBeforeNavigate?: (id: string) => void;
};

const HEADER_OFFSET_PX = 56; // 3.5rem site header
const NAV_HEIGHT_PX = 44;

export function JobDetailSectionNav({
  items,
  observeKey = "default",
  onBeforeNavigate,
}: JobDetailSectionNavProps) {
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");
  const navRef = useRef<HTMLElement | null>(null);
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const itemIds = useMemo(() => items.map((item) => item.id), [items]);

  useEffect(() => {
    if (items[0]?.id) setActiveId(items[0].id);
  }, [items]);

  useEffect(() => {
    if (itemIds.length === 0) return;

    const elements = itemIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) =>
              a.boundingClientRect.top - b.boundingClientRect.top,
          );
        if (visible[0]?.target?.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        root: null,
        rootMargin: `-${HEADER_OFFSET_PX + NAV_HEIGHT_PX + 8}px 0px -55% 0px`,
        threshold: [0, 0.1, 0.25],
      },
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [itemIds, observeKey]);

  useEffect(() => {
    const button = buttonRefs.current.get(activeId);
    if (!button) return;
    button.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [activeId]);

  const scrollToSection = useCallback(
    (id: string) => {
      onBeforeNavigate?.(id);
      setActiveId(id);

      const runScroll = () => {
        const el = document.getElementById(id);
        if (!el) return false;
        const top =
          el.getBoundingClientRect().top +
          window.scrollY -
          (HEADER_OFFSET_PX + NAV_HEIGHT_PX + 8);
        window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
        return true;
      };

      if (runScroll()) return;

      // 遅延マウントされたセクション向けに短く再試行
      window.requestAnimationFrame(() => {
        if (runScroll()) return;
        window.setTimeout(() => {
          runScroll();
        }, 80);
      });
    },
    [onBeforeNavigate],
  );

  if (items.length === 0) return null;

  return (
    <nav
      ref={navRef}
      className="job-detail-section-nav"
      aria-label="求人詳細の項目ナビ"
    >
      <div className="job-detail-section-nav-inner">
        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              ref={(node) => {
                if (node) buttonRefs.current.set(item.id, node);
                else buttonRefs.current.delete(item.id);
              }}
              onClick={() => scrollToSection(item.id)}
              className={`job-detail-section-nav-item${isActive ? " is-active" : ""}`}
              aria-current={isActive ? "true" : undefined}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
