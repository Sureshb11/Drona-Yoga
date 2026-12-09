import Link from "next/link";
import { Compass } from "lucide-react";
import { SunriseOrnament } from "@/components/brand/ornament";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main-content" className="surface-tint grid flex-1 place-items-center px-6 py-24">
      <div className="flex max-w-md flex-col items-center gap-5 text-center">
        <SunriseOrnament className="size-40" />
        <p className="text-eyebrow">Page not found</p>
        <h1 className="text-title">This path leads somewhere quieter</h1>
        <p className="text-muted-foreground">
          The page you&apos;re looking for doesn&apos;t exist or has moved.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild className="rounded-full">
            <Link href="/">
              <Compass aria-hidden="true" />
              Back to home
            </Link>
          </Button>
          <Button asChild variant="outline" className="rounded-full">
            <Link href="/programs">Browse programs</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
