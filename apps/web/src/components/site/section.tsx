import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SectionProps {
  id?: string;
  eyebrow?: string;
  title?: string;
  description?: ReactNode;
  align?: "left" | "center";
  className?: string;
  children?: ReactNode;
}

/** Marketing section with consistent vertical rhythm and heading treatment. */
export function Section({
  id,
  eyebrow,
  title,
  description,
  align = "left",
  className,
  children,
}: SectionProps) {
  return (
    <section
      id={id}
      className={cn("mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24", className)}
    >
      {(eyebrow || title || description) && (
        <div
          className={cn(
            "mb-10 flex max-w-2xl flex-col gap-3 sm:mb-14",
            align === "center" && "mx-auto items-center text-center",
          )}
        >
          {eyebrow && <p className="text-eyebrow">{eyebrow}</p>}
          {title && <h2 className="text-title sm:text-4xl">{title}</h2>}
          {description && <p className="text-lg text-muted-foreground">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHero({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="surface-tint border-b">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-16 sm:px-6 sm:py-20">
        <p className="text-eyebrow">{eyebrow}</p>
        <h1 className="text-display max-w-3xl">{title}</h1>
        <p className="max-w-2xl text-lg text-muted-foreground">{description}</p>
        {children}
      </div>
    </div>
  );
}
