import type { LanguageModel } from "ai";

/** The v4 model spec, taken from `ai` (`@ai-sdk/provider` isn't a direct dependency). */
type LanguageModelV4 = Extract<LanguageModel, { specificationVersion: "v4" }>;
type LanguageModelV4CallOptions = Parameters<LanguageModelV4["doStream"]>[0];

/**
 * A serializable model reference for workflows (007 spike check 1b, condition 3; threat
 * row RR12). Only `{ id }` crosses into the workflow and its event log; the real model
 * (and any API key in its headers) is resolved by `getChatModel()` inside the durable
 * model step. Never pass a provider instance to a workflow: its serializer writes the
 * resolved headers, including the key, into the event log (spike check 1c).
 */
const WORKFLOW_SERIALIZE = Symbol.for("workflow-serialize");
const WORKFLOW_DESERIALIZE = Symbol.for("workflow-deserialize");

async function resolveModel(id: string): Promise<LanguageModelV4> {
  "use step";
  const { getChatModel } = await import("@/lib/server/ai/providers");
  return (await getChatModel(id)) as LanguageModelV4;
}

export class ModelRef implements LanguageModelV4 {
  readonly specificationVersion = "v4" as const;
  readonly provider = "persona-studio";
  readonly supportedUrls = {};
  constructor(readonly modelId: string) {}

  static [WORKFLOW_SERIALIZE](m: ModelRef) {
    return { id: m.modelId };
  }
  static [WORKFLOW_DESERIALIZE](d: { id: string }) {
    return new ModelRef(d.id);
  }

  async doGenerate(options: LanguageModelV4CallOptions) {
    return (await resolveModel(this.modelId)).doGenerate(options);
  }
  async doStream(options: LanguageModelV4CallOptions) {
    return (await resolveModel(this.modelId)).doStream(options);
  }
}
