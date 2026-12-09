"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { Menu } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { AREA_LABEL, isNavItemActive, visibleNavigation, type AppArea } from "@/lib/navigation";
import { cn } from "@/lib/utils";

interface NavListProps {
  area: AppArea;
  /** Include pages that still render development data (UI preview on). */
  showPreview: boolean;
  onNavigate?: () => void;
}

function NavItems({
  area,
  showPreview,
  onNavigate,
  pathname,
}: NavListProps & { pathname: string | null }) {
  return (
    <div className="flex flex-col gap-6">
      {visibleNavigation(area, showPreview).map((section, index) => (
        <div key={section.title ?? index} className="flex flex-col gap-1">
          {section.title && (
            <p className="px-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {section.title}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const active = pathname !== null && isNavItemActive(item, pathname);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors",
                      "hover:bg-accent/60 hover:text-foreground",
                      active && "bg-accent text-accent-foreground hover:bg-accent",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function ActiveNavItems(props: NavListProps) {
  return <NavItems {...props} pathname={usePathname()} />;
}

/**
 * The pathname is URL data, so it's read inside a Suspense boundary; the fallback renders the same
 * links without an active state, keeping the nav in the prerendered shell of dynamic routes.
 */
function NavList(props: NavListProps) {
  return (
    <Suspense fallback={<NavItems {...props} pathname={null} />}>
      <ActiveNavItems {...props} />
    </Suspense>
  );
}

export function AppSidebarNav({ area, showPreview }: { area: AppArea; showPreview: boolean }) {
  return (
    <nav aria-label={`${AREA_LABEL[area]} navigation`}>
      <NavList area={area} showPreview={showPreview} />
    </nav>
  );
}

export function AppMobileNav({ area, showPreview }: { area: AppArea; showPreview: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation">
          <Menu aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 max-w-[85vw] gap-0">
        <SheetHeader className="border-b">
          <SheetTitle className="sr-only">{AREA_LABEL[area]} navigation</SheetTitle>
          <SheetDescription className="sr-only">Sections of the {area} area</SheetDescription>
          <BrandLogo size={28} />
        </SheetHeader>
        <nav aria-label={`${AREA_LABEL[area]} navigation`} className="overflow-y-auto p-3">
          <NavList area={area} showPreview={showPreview} onNavigate={() => setOpen(false)} />
        </nav>
      </SheetContent>
    </Sheet>
  );
}
