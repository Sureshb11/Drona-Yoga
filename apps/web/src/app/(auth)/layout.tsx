import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { SunriseOrnament } from "@/components/brand/ornament";
import { brand } from "@/lib/brand";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="surface-tint relative hidden flex-col justify-between overflow-hidden border-r bg-card p-10 lg:flex">
        <BrandLogo />
        <SunriseOrnament className="absolute top-1/2 left-1/2 size-[32rem] -translate-x-1/2 -translate-y-1/2 opacity-90" />
        <div className="relative flex max-w-md flex-col gap-3">
          <p className="font-heading text-3xl leading-snug">
            &ldquo;Practice is not about perfection. It&apos;s about showing up, breath by
            breath.&rdquo;
          </p>
          <p className="text-sm text-muted-foreground">The {brand.name} teaching philosophy</p>
        </div>
      </aside>
      <main id="main-content" className="flex flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="lg:invisible">
            <BrandLogo size={28} />
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to site
          </Link>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          {children}
        </div>
      </main>
    </div>
  );
}
