"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { SignOutButton } from "./auth/sign-out-button";
import { useStudio } from "./studio-provider";
import { StudioSidebar } from "./studio-sidebar";
import { StudioTopbar } from "./studio-topbar";
export function StudioShell({ children }: { children: ReactNode }) {
  const { data } = useStudio();
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const [mobile, setMobile] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const dialog = search.get("dialog");
  const setDialog = (name?: string) => {
    const params = new URLSearchParams(search.toString());
    if (name) params.set("dialog", name);
    else params.delete("dialog");
    router.push(`${pathname}${params.size ? `?${params}` : ""}`, {
      scroll: false,
    });
  };
  useEffect(() => {
    if (!mobile) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const sidebar =
      shell.current?.querySelector<HTMLElement>("#studio-navigation");
    const elements = () =>
      Array.from(
        sidebar?.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled])",
        ) ?? [],
      ).filter((e) => e.getClientRects().length);
    elements()[0]?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobile(false);
        return;
      }
      if (event.key !== "Tab") return;
      const items = elements();
      const first = items[0];
      const last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [mobile]);
  return (
    <div className="studio-shell" ref={shell}>
      <StudioSidebar
        viewer={data.viewer}
        personas={Object.values(data.personas)}
        rooms={data.rooms}
        pathname={pathname}
        open={mobile}
        onNavigate={() => setMobile(false)}
        onDialog={setDialog}
      />
      {mobile && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="main-shell" inert={mobile}>
        <StudioTopbar
          viewer={data.viewer}
          pathname={pathname}
          personas={data.personas}
          rooms={data.rooms}
          mobileOpen={mobile}
          onMenu={() => setMobile(true)}
        />
        {children}
      </div>
      <Dialog
        open={["help", "workspace", "about"].includes(dialog ?? "")}
        onOpenChange={(open) => {
          if (!open) setDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog === "help"
                ? "A good place to start"
                : dialog === "workspace"
                  ? "Your personal studio"
                  : "A little more human."}
            </DialogTitle>
            <DialogDescription>Persona Studio</DialogDescription>
          </DialogHeader>
          <p>
            {dialog === "help"
              ? // 015 US5 (#194, R15): describes what's there now.
                [
                  "Choose a persona to start a conversation. Edit its Soul, Knowledge, Memory, Tools and Boundaries to shape its perspective.",
                  data.features?.rooms
                    ? "Rooms bring several personas into one discussion."
                    : "",
                  "Artifacts keeps the documents your personas write with you.",
                ]
                  .filter(Boolean)
                  .join(" ")
              : dialog === "workspace"
                ? `${data.viewer.name} · ${data.viewer.plan}. Your personas, knowledge and conversations are saved to your account.`
                : "A quiet space for different perspectives, grounded in knowledge."}
          </p>
          {dialog === "workspace" && <SignOutButton />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
