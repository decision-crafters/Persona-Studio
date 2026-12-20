"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

const TABS = [
  { id: "run", label: "Room run" },
  { id: "settings", label: "Room settings" },
  { id: "schedules", label: "Schedules" },
  { id: "outcome", label: "Outcome" },
] as const;

export type RoomPanelTab = (typeof TABS)[number]["id"];

/**
 * Room run, settings, schedules and outcome, beside the conversation on a wide
 * screen and as a drawer on a narrow one (#168).
 */
export function RoomSidePanel({
  open,
  tab,
  onTab,
  onClose,
  children,
}: {
  open: boolean;
  tab: RoomPanelTab;
  onTab: (tab: RoomPanelTab) => void;
  onClose: () => void;
  children: Record<RoomPanelTab, ReactNode>;
}) {
  const id = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <aside
      className="context-panel room-side-panel"
      role="complementary"
      aria-labelledby={`${id}-title`}
      hidden={!open}
    >
      <header>
        <h2 id={`${id}-title`}>Room panels</h2>
        <button
          ref={closeRef}
          type="button"
          aria-label="Close room panels"
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </header>
      <div className="room-panel-tabs" role="tablist" aria-label="Room panels">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`${id}-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`${id}-${item.id}-panel`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => onTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${id}-${tab}-panel`}
        aria-labelledby={`${id}-${tab}`}
        className="room-panel-body"
      >
        {children[tab]}
      </div>
    </aside>
  );
}
