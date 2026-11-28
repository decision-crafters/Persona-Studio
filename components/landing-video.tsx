"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The landing page's demo video (016 US1, FR-001, FR-002; contracts/video.md). Silent and
 * looping, with a poster and a text description. It plays only when the visitor hasn't
 * asked for reduced motion, and a visible button pauses and plays it.
 */
export function LandingVideo({ describedBy }: { describedBy: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      void v.play().catch(() => {});
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <video
        ref={video}
        muted
        loop
        playsInline
        preload="metadata"
        poster="/demo/poster.png"
        width={1280}
        height={720}
        aria-describedby={describedBy}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="aspect-video w-full rounded-xl border border-border bg-card"
      >
        <source src="/demo/demo.webm" type="video/webm" />
      </video>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => {
          const v = video.current;
          if (!v) return;
          if (v.paused) void v.play().catch(() => {});
          else v.pause();
        }}
      >
        {playing ? (
          <>
            <Pause aria-hidden="true" /> Pause the demo video
          </>
        ) : (
          <>
            <Play aria-hidden="true" /> Play the demo video
          </>
        )}
      </Button>
    </div>
  );
}
