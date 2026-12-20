import { MockupStudioShell } from "@/components/mockup/studio-shell";

export default function MockupArtifactsPage() {
  return (
    <MockupStudioShell>
      <main className="editor-page">
        <div className="editor-heading">
          <div>
            <span className="eyebrow">ARTIFACTS</span>
            <h1>Saved work from this persona</h1>
            <p>
              Synthetic sample only. Open the conversation to see the cited
              reply this note came from.
            </p>
          </div>
        </div>
        <article className="editor-surface">
          <h2>Seminar notes</h2>
          <p>
            Nia Calder · Finished run. The notes cite the flood-memory passage.
          </p>
        </article>
      </main>
    </MockupStudioShell>
  );
}
