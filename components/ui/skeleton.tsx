import { cn } from "@/lib/utils";

/**
 * A loading placeholder in the shape of the content (015 US5, R21; DESIGN.md Components
 * `skeleton`: the secondary surface, `rounded.md`). It pulses gently and is static when
 * reduced motion is set. Decorative: the region it sits in carries the loading status.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("skeleton", className)}
      {...props}
    />
  );
}

export { Skeleton };
