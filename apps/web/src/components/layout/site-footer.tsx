import Link from "next/link";
import { BrandLogo } from "@/components/brand/brand-logo";
import { brand } from "@/lib/brand";

const columns = [
  {
    title: "Practice",
    links: [
      { label: "Yoga programs", href: "/programs" },
      { label: "Instructors", href: "/instructors" },
      { label: "Membership plans", href: "/membership" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About us", href: "/about" },
      { label: "Contact", href: "/contact" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Log in", href: "/login" },
      { label: "Create account", href: "/register" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t bg-card/50">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="flex max-w-xs flex-col gap-4">
          <BrandLogo />
          <p className="text-sm text-muted-foreground">
            {brand.tagline ?? "Live online yoga with experienced teachers, in small batches."}
          </p>
          {brand.supportEmail && (
            <a
              href={`mailto:${brand.supportEmail}`}
              className="w-fit text-sm font-medium text-primary-strong hover:underline"
            >
              {brand.supportEmail}
            </a>
          )}
        </div>
        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title} className="flex flex-col gap-3">
            <p className="text-sm font-semibold">{column.title}</p>
            <ul className="flex flex-col gap-2">
              {column.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t">
        <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-muted-foreground sm:px-6">
          © {brand.name}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
