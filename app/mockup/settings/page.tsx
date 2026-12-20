import { MockupStudioShell } from "@/components/mockup/studio-shell";

export default function MockupSettingsPage() {
  return (
    <MockupStudioShell>
      <main className="editor-page">
        <div className="editor-heading">
          <div>
            <span className="eyebrow">SETTINGS</span>
            <h1>Workspace settings</h1>
            <p>
              Synthetic sample only. This mockup does not change the live
              studio.
            </p>
          </div>
        </div>
        <section className="editor-surface">
          <h2>Model</h2>
          <p>Demo model. The live Settings page chooses the workspace model.</p>
        </section>
        <section className="editor-surface">
          <h2>Owner</h2>
          <p>Example Owner. No keys or account details are shown here.</p>
        </section>
      </main>
    </MockupStudioShell>
  );
}
