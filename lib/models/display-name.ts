/**
 * Friendly model names (015 US4, FR-012; research R9). The main interface shows these;
 * the exact model id stays available in a Details view.
 */

/** Provider prefixes the app uses in model ids (`provider:model`). */
const PROVIDERS = new Set([
  "ollama",
  "openai-compatible",
  "mock",
  // Vercel AI Gateway providers.
  "alibaba",
  "amazon",
  "anthropic",
  "azure",
  "bedrock",
  "cerebras",
  "cohere",
  "deepseek",
  "fireworks",
  "google",
  "groq",
  "meta",
  "mistral",
  "moonshotai",
  "openai",
  "perplexity",
  "togetherai",
  "vercel",
  "vertex",
  "xai",
  "zai",
]);

/** Known models, by name without the provider prefix or hosting tags. */
const NAMES: Record<string, string> = {
  "deepseek-v4.1-flash": "DeepSeek V4.1 Flash",
  "gpt-oss:120b": "GPT-OSS 120B",
  "gpt-oss:20b": "GPT-OSS 20B",
  "glm-5.3-flash": "GLM 5.3 Flash",
  "kimi-k3.1-pro": "Kimi K3.1 Pro",
  "mimo-v2.6-flash": "MiMo V2.6 Flash",
  "muse-spark-open": "Muse Spark Open",
};

/** Hosting tags that say where a model runs, not what it is. */
const TAGS = new Set(["cloud", "latest"]);

const ACRONYMS: Record<string, string> = {
  ai: "AI",
  glm: "GLM",
  gpt: "GPT",
  oss: "OSS",
  vl: "VL",
};

const MAX = 40;

function clip(name: string): string {
  return name.length > MAX ? `${name.slice(0, MAX - 1)}…` : name;
}

function word(token: string): string {
  const lower = token.toLowerCase();
  if (ACRONYMS[lower]) return ACRONYMS[lower];
  // Sizes: 120b → 120B, 1.5m → 1.5M.
  if (/^\d+(\.\d+)?[bmk]$/.test(lower)) return lower.toUpperCase();
  // Otherwise capitalise: deepseek → Deepseek, v4.1 → V4.1, k3.1 → K3.1.
  return lower[0].toUpperCase() + lower.slice(1);
}

/** A readable name from a model name (no provider prefix): `gemma4:31b` → "Gemma 4 31B". */
export function deriveModelName(name: string): string {
  const tokens = name
    .split(/[-_:/\s]+/)
    .filter(Boolean)
    .filter((t) => !TAGS.has(t.toLowerCase()))
    // A tag joined to a size: 480b-cloud is split above; this keeps "480b".
    .flatMap((t) => {
      // A name joined to its version: gemma4 → gemma 4, llama3.3 → llama 3.3.
      const m = /^([a-z]{2,})(\d[\d.]*)$/i.exec(t);
      return m ? [m[1], m[2]] : [t];
    });
  return clip(tokens.map(word).join(" ")) || "Unknown model";
}

/** The display name for a model id such as `ollama:deepseek-v4.1-flash`. */
export function displayModelName(id: string): string {
  const colon = id.indexOf(":");
  const name =
    colon > 0 && PROVIDERS.has(id.slice(0, colon)) ? id.slice(colon + 1) : id;
  const bare = name
    .split(":")
    .filter((t) => !TAGS.has(t.toLowerCase()))
    .join(":");
  const known = NAMES[bare] ?? NAMES[name];
  if (known) return known;
  return deriveModelName(name);
}
