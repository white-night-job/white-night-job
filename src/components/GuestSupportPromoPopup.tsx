"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  SupportCareMemberGates,
  SupportCarePromoView,
  useSupportCarePromo,
} from "@/components/TopSearchFollowCtas";
import { useUserSession } from "@/components/UserSessionProvider";

/**
 * 未ログインユーザー向け：トップページを開いたときだけ診断・相談ポップアップを出す。
 * 閉じた履歴による再表示制限はしない（トップ再アクセス・再読込で再表示）。
 */
export function GuestSupportPromoPopup() {
  const pathname = usePathname() || "";
  const { isLoggedIn, ready } = useUserSession();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const isTopPage = pathname === "/";

  const close = useCallback(() => setOpen(false), []);

  const { gate, setGate, handleAiChat, handleDiagnosis, handleSalesStyleDiagnosis } =
    useSupportCarePromo({ onBeforeAction: close });

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (isLoggedIn || !isTopPage) {
      setOpen(false);
      return;
    }
    setOpen(true);
  }, [ready, isLoggedIn, isTopPage, pathname]);

  useEffect(() => {
    if (!open) return;

    const scrollY = window.scrollY;
    const { style } = document.body;
    const previous = {
      position: style.position,
      top: style.top,
      left: style.left,
      right: style.right,
      width: style.width,
      overflow: style.overflow,
    };

    style.position = "fixed";
    style.top = `-${scrollY}px`;
    style.left = "0";
    style.right = "0";
    style.width = "100%";
    style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      style.position = previous.position;
      style.top = previous.top;
      style.left = previous.left;
      style.right = previous.right;
      style.width = previous.width;
      style.overflow = previous.overflow;
      window.scrollTo(0, scrollY);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, close]);

  if (!mounted) return null;

  return (
    <>
      {open
        ? createPortal(
            <div className="guest-support-promo-root" role="presentation">
              <button
                type="button"
                aria-label="閉じる"
                className="guest-support-promo-backdrop"
                onClick={close}
              />
              <div className="guest-support-promo-viewport">
                <div
                  className="guest-support-promo-dialog"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="guest-support-promo-heading"
                >
                  <button
                    type="button"
                    className="guest-support-promo-close"
                    aria-label="閉じる"
                    onClick={close}
                  >
                    <span aria-hidden>×</span>
                  </button>
                  <div className="guest-support-promo-scroll">
                    <SupportCarePromoView
                      headingId="guest-support-promo-heading"
                      className="tc-section tc-section--popup"
                      handleAiChat={handleAiChat}
                      handleDiagnosis={handleDiagnosis}
                      handleSalesStyleDiagnosis={handleSalesStyleDiagnosis}
                    />
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
      <SupportCareMemberGates gate={gate} onClose={() => setGate(null)} />
    </>
  );
}
