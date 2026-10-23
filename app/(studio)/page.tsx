"use client";
import PersonaStudio from "@/components/persona-studio";
import { useStudio } from "@/components/studio-provider";
export default function LibraryPage() {
  const { data } = useStudio();
  return (
    <PersonaStudio personas={Object.values(data.personas)} rooms={data.rooms} />
  );
}
