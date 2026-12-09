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
import { PUBLIC_NAVIGATION } from "@/lib/navigation";
import { cn } from "@/lib/utils";

function isActive(pathname: string | null, href: string) {
  return pathname !== null && (pathname === href || pathname.startsWith(`${href}/`));
}

/** Reads the pathname inside Suspense (it's URL data); the fallback shows links without highlight. */
function WithPathname({ children }: { children: (pathname: string | null) => React.ReactNode }) {
  return (
    <Suspense fallback={children(null)}>
      <PathnameReader render={children} />
    </Suspense>
  );
}

function PathnameReader({ render }: { render: (pathname: string) => React.ReactNode }) {
  return render(usePathname());
}

export function PublicNavLinks() {
  return <WithPathname>{(pathname) => <PublicNavList pathname={pathname} />}</WithPathname>;
}

function PublicNavList({ pathname }: { pathname: string | null }) {
  return (
    <ul className="hidden items-center gap-1 lg:flex">
      {PUBLIC_NAVIGATION.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            aria-current={isActive(pathname, item.href) ? "page" : undefined}
            className={cn(
              "rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
              "aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground",
            )}
          >
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PublicMobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
          <Menu aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-80 max-w-[85vw]">
        <SheetHeader>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Site navigation</SheetDescription>
          <BrandLogo size={28} />
        </SheetHeader>
        <nav aria-label="Main" className="flex flex-col gap-1 px-4">
          <WithPathname>
            {(pathname) =>
              PUBLIC_NAVIGATION.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  className="rounded-lg px-3 py-3 text-base font-medium hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
                >
                  {item.label}
                </Link>
              ))
            }
          </WithPathname>
        </nav>
        <div className="mt-auto flex flex-col gap-2 p-4">
          <Button asChild variant="outline" onClick={() => setOpen(false)}>
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild onClick={() => setOpen(false)}>
            <Link href="/register">Start your practice</Link>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
