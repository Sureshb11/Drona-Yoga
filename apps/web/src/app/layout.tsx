import type { Metadata, Viewport } from "next";
import { TooltipProvider } from "@/components/ui/tooltip";
import { brand, theme, themeCss } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: `${brand.name} · Live online yoga`, template: `%s · ${brand.name}` },
  description:
    brand.tagline ??
    `${brand.name}: live online yoga classes with experienced instructors in small batches.`,
  icons: { icon: brand.logo },
};

export const viewport: Viewport = {
  themeColor: theme.light.background,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className="h-full antialiased">
      <head>
        {/* Brand theme tokens (validated hex colours and font lists) rendered as CSS variables. */}
        <style id="brand-theme" dangerouslySetInnerHTML={{ __html: themeCss }} />
      </head>
      <body className="flex min-h-full flex-col">
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
      </body>
    </html>
  );
}
