"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ChatBot } from "@/components/ChatBot";
import { CompareProvider } from "@/components/CompareProvider";
import { Footer } from "@/components/Footer";
import { GuestSupportPromoPopup } from "@/components/GuestSupportPromoPopup";
import { Header } from "@/components/Header";
import { SiteVisitTracker } from "@/components/SiteVisitTracker";
import { UniqueVisitorTracker } from "@/components/UniqueVisitorTracker";
import { trackInternalNavigation } from "@/lib/internal-navigation";

/**
 * Public site chrome. Admin routes (/admin/*) render children only —
 * admin has its own layout without site header/footer/nav.
 */
export function SiteShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "";

  useEffect(() => {
    trackInternalNavigation(pathname);
  }, [pathname]);

  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isDraftPreviewShareRoute = pathname.startsWith("/preview/share");
  const isShopDashboardRoute =
    pathname === "/shop-dashboard" || pathname.startsWith("/shop-dashboard/");

  if (isAdminRoute || isDraftPreviewShareRoute) {
    return <div className="flex min-h-screen flex-1 flex-col">{children}</div>;
  }

  if (isShopDashboardRoute) {
    return (
      <CompareProvider>
        <Header />
        <main className="min-w-0 flex-1">{children}</main>
        <Footer />
      </CompareProvider>
    );
  }

  return (
    <CompareProvider>
      <SiteVisitTracker />
      <UniqueVisitorTracker />
      <Header />
      <main className="min-w-0 flex-1">{children}</main>
      <Footer />
      <ChatBot />
      <GuestSupportPromoPopup />
    </CompareProvider>
  );
}
