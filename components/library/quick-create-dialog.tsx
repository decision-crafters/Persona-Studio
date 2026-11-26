"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { createPersona } from "@/lib/server/actions/personas";

/**
 * G9 / 001 T102 (US5 scenario 1, FR-001): create a persona from a name alone. The server
 * picks a distinct avatar and accent; the new persona starts with no knowledge, memory
 * or tools, and opens in the editor's Knowledge tab.
 */
export function QuickCreateDialog({
  trigger = "button",
  onCreated,
  describedBy,
}: {
  trigger?: "button" | "icon";
  onCreated?: () => void;
  /** 015 US3: the id of visible text saying what Quick create does. */
  describedBy?: string;
}) {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    const r = await createPersona({ name: name.trim() });
    setBusy(false);
    if (!r.ok) return setError(r.error.message);
    setOpen(false);
    setName("");
    onCreated?.();
    router.push(`/personas/${r.data.id}/edit?tab=knowledge`);
    router.refresh();
  }

  return (
    <>
      {trigger === "icon" ? (
        <button
          type="button"
          aria-label="Quick create persona"
          onClick={() => setOpen(true)}
        >
          <Plus size={14} />
        </button>
      ) : (
        <Button
          type="button"
          variant="outline"
          aria-describedby={describedBy}
          onClick={() => setOpen(true)}
        >
          <Plus data-icon="inline-start" />
          Quick create
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Quick create a persona</DialogTitle>
          <DialogDescription>
            Just a name. You get a portrait and color of its own, and can add
            knowledge, tools and a voice later.
          </DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim() && !busy) void create();
            }}
          >
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                id={`${id}-name`}
                autoFocus
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Wren"
              />
            </Field>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>
                Cancel
              </DialogClose>
              <Button type="submit" disabled={!name.trim() || busy}>
                {busy ? "Creating…" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
