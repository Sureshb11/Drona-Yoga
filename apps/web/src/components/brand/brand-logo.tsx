import Image from "next/image";
import Link from "next/link";
import { brand } from "@/lib/brand";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  className?: string;
  size?: number;
  showName?: boolean;
  /** Wraps the logo in a link (default: home). Pass null to render without a link. */
  href?: string | null;
}

/** The configured brand mark and name. Never hard-code brand assets elsewhere. */
export function BrandLogo({ className, size = 32, showName = true, href = "/" }: BrandLogoProps) {
  const content = (
    <>
      <Image
        src={brand.logo}
        alt={showName ? "" : brand.name}
        width={size}
        height={size}
        unoptimized
        className="shrink-0"
      />
      {showName && (
        <span className="font-heading text-xl leading-none font-medium tracking-tight">
          {brand.name}
        </span>
      )}
    </>
  );
  const classes = cn("inline-flex items-center gap-2.5", className);
  if (href === null) return <span className={classes}>{content}</span>;
  return (
    <Link href={href} className={cn(classes, "rounded-md")} aria-label={`${brand.name} home`}>
      {content}
    </Link>
  );
}
