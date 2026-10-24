import Link from "next/link";
import { Compass } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
export function StudioPlaceholder({ title }: { title: string }) {
  return (
    <main className="library-content">
      <div className="empty-state">
        <Compass />
        <h1>{title}</h1>
        <p>Coming in a later phase</p>
        <Link href="/studio" className={buttonVariants({ variant: "outline" })}>
          Back to persona library
        </Link>
      </div>
    </main>
  );
}
export function MissingStudioItem() {
  return (
    <main className="library-content">
      <div className="empty-state">
        <Compass />
        <h1>Not found in this preview</h1>
        <p>
          This persona or conversation is unavailable. Session-only items reset
          on a full reload.
        </p>
        <Link href="/studio" className={buttonVariants({ variant: "outline" })}>
          Back to persona library
        </Link>
      </div>
    </main>
  );
}
