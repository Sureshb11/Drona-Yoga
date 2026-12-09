import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

const TINTS = [
  "bg-primary/15 text-primary-strong",
  "bg-secondary/40 text-foreground",
  "bg-accent text-accent-foreground",
  "bg-info/10 text-info",
  "bg-success/10 text-success",
];

function tintFor(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TINTS[hash % TINTS.length] ?? TINTS[0]!;
}

interface UserAvatarProps {
  name: string;
  src?: string | null;
  className?: string;
  /** Overrides the tint, e.g. on coloured surfaces where translucent tints lose contrast. */
  fallbackClassName?: string;
}

/** Photo when available, otherwise initials on a stable per-name tint. */
export function UserAvatar({ name, src, className, fallbackClassName }: UserAvatarProps) {
  return (
    <Avatar className={cn("size-9", className)}>
      {src && <AvatarImage src={src} alt="" />}
      <AvatarFallback className={cn("text-xs font-semibold", fallbackClassName ?? tintFor(name))}>
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
