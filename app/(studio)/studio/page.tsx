"use client";
import PersonaStudio from "@/components/persona-studio";
import { useStudio } from "@/components/studio-provider";

/** Persona library. Lives at /studio since / became the public landing page. */
export default function LibraryPage() {
  const { data } = useStudio();
  return (
    <PersonaStudio personas={Object.values(data.personas)} rooms={data.rooms} />
  );
}
