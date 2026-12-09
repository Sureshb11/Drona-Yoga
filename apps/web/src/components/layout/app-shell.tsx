import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { AREA_LABEL, type AppArea } from "@/lib/navigation";
import { isUiPreviewEnabled } from "@/server/preview";
import { AppMobileNav, AppSidebarNav } from "./app-nav";
import { PreviewBanner } from "./preview-banner";
import { SidebarUser } from "./sidebar-user";
import { UserMenu } from "./user-menu";

interface AppShellProps {
  area: AppArea;
  children: ReactNode;
}

/** Signed-in workspace layout (inside AreaGate): sidebar on desktop, drawer on mobile, sticky top bar. */
export function AppShell({ area, children }: AppShellProps) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-card/70 lg:flex">
        <div className="flex h-16 shrink-0 items-center border-b px-5">
          <BrandLogo size={28} />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-5">
          <AppSidebarNav area={area} showPreview={isUiPreviewEnabled} />
        </div>
        <SidebarUser area={area} />
      </aside>

      <div className="flex min-w-0 flex-col">
        {isUiPreviewEnabled && <PreviewBanner />}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur-md sm:px-6">
          <AppMobileNav area={area} showPreview={isUiPreviewEnabled} />
          <div className="lg:hidden">
            <BrandLogo size={26} showName={false} />
          </div>
          <p className="hidden text-sm text-muted-foreground lg:block">
            {AREA_LABEL[area]} workspace
          </p>
          <div className="ml-auto">
            <UserMenu area={area} showPreview={isUiPreviewEnabled} />
          </div>
        </header>
        <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
