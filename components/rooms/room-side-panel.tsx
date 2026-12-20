"use client";
import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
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
  const tabRefs = useRef<
    Partial<Record<RoomPanelTab, HTMLButtonElement | null>>
  >({});
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const moveTab = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = TABS.findIndex((item) => item.id === tab);
    let next = index;
    if (event.key === "ArrowRight" || event.key === "ArrowDown")
      next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp")
      next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    else return;
    event.preventDefault();
    const target = TABS[next]!.id;
    onTab(target);
    tabRefs.current[target]?.focus();
  };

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
            ref={(element) => {
              tabRefs.current[item.id] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`${id}-${item.id}-panel`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => onTab(item.id)}
            onKeyDown={moveTab}
          >
            {item.label}
          </button>
        ))}
      </div>
      {TABS.map((item) => (
        <div
          key={item.id}
          role="tabpanel"
          id={`${id}-${item.id}-panel`}
          aria-labelledby={`${id}-${item.id}`}
          className="room-panel-body"
          hidden={tab !== item.id}
        >
          {children[item.id]}
        </div>
      ))}
    </aside>
  );
}
