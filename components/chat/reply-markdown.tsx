"use client";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { splitMarkers } from "@/lib/chat/to-view";

/**
 * A persona's reply as Markdown (R12; 009 threat-model I6–I8). Model output is untrusted:
 *
 * - **HTML** is parsed, then sanitized to a formatting subset (GitHub's schema without
 *   inline styles): no script, style, iframe, form or event handler survives (I6).
 * - **Images** never load on their own. Each https image is a button naming the host;
 *   the image is fetched only when the owner clicks it, with no referrer. Any other
 *   image stays as its alt text. A reply can't send data out through an image (I7).
 * - **Links** are http(s) or mailto only, open in a new tab with no opener or referrer,
 *   and show their host when the text doesn't (I8).
 * - **Citations** `[1]`, `[T1]` become chips after sanitizing, so the model can't forge
 *   one, and markers inside code stay text.
 */
const schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    "*": (defaultSchema.attributes?.["*"] ?? []).filter((a) => a !== "style"),
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto"],
    src: ["https"],
  },
};

type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

const CITATION_TAG = "citation-ref";

/** Splits text nodes on known citation markers, outside code, pre and links. */
function rehypeCitations(known: Set<string>) {
  return () => (tree: HastNode) => {
    const walk = (node: HastNode) => {
      if (!node.children) return;
      if (
        node.type === "element" &&
        ["code", "pre", "a"].includes(node.tagName ?? "")
      )
        return;
      node.children = node.children.flatMap((child): HastNode[] => {
        if (child.type !== "text" || !child.value) {
          walk(child);
          return [child];
        }
        const segments = splitMarkers(child.value, known);
        if (!segments.some((s) => s.kind === "marker")) return [child];
        return segments.map((s) =>
          s.kind === "text"
            ? { type: "text", value: s.text }
            : {
                type: "element",
                tagName: CITATION_TAG,
                properties: { dataLabel: s.label },
                children: [],
              },
        );
      });
    };
    walk(tree);
  };
}

/** An absolute URL whose protocol is allowed, or null. */
function safeUrl(raw: unknown, protocols: string[]): URL | null {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    return protocols.includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

const textOf = (node: HastNode | undefined): string =>
  node?.type === "text"
    ? (node.value ?? "")
    : (node?.children ?? []).map(textOf).join("");

function ReplyImage({ src, alt }: { src?: unknown; alt?: string }) {
  const [shown, setShown] = useState(false);
  const url = safeUrl(src, ["https:"]);
  const label = alt?.trim() || "image";
  if (!url) return <span className="reply-image-alt">[{label}]</span>;
  if (shown)
    return (
      // The owner chose to load it; plain img so nothing is proxied or cached for them.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url.href}
        alt={alt ?? ""}
        referrerPolicy="no-referrer"
        className="reply-image-loaded"
      />
    );
  return (
    <button
      type="button"
      className="reply-image"
      onClick={() => setShown(true)}
    >
      Show image: {label} (from {url.host})
    </button>
  );
}

/** The chip renderer for the reply being shown (components below are module-level). */
const ChipContext = createContext<(label: string) => ReactNode>(
  (label) => `[${label}]`,
);

function ReplyLink({
  node,
  href,
  children,
}: {
  node?: unknown;
  href?: string;
  children?: ReactNode;
}) {
  const url = safeUrl(href, ["http:", "https:", "mailto:"]);
  if (!url) return <>{children}</>;
  const shown = textOf(node as HastNode);
  const where = url.protocol === "mailto:" ? url.pathname : url.host;
  return (
    <a href={url.href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
      {!shown.includes(where) && (
        <span className="reply-link-host"> ({where})</span>
      )}
    </a>
  );
}

function ReplyCitation({ node }: { node?: HastNode }) {
  const renderChip = useContext(ChipContext);
  return <>{renderChip(String(node?.properties?.dataLabel ?? ""))}</>;
}

// Stable identities: a new component type on each render would remount the chip
// buttons and lose focus when the source panel closes (T070).
const COMPONENTS = {
  a: ReplyLink,
  img: ({ src, alt }: { src?: unknown; alt?: string }) => (
    <ReplyImage src={src} alt={alt} />
  ),
  [CITATION_TAG]: ReplyCitation,
} as Components;
const REMARK = [remarkGfm];

export function ReplyMarkdown({
  text,
  known,
  renderChip,
}: {
  text: string;
  known: Set<string>;
  renderChip: (label: string) => ReactNode;
}) {
  const knownKey = [...known].sort().join(",");
  const rehype = useMemo(
    () => [
      rehypeRaw,
      [rehypeSanitize, schema],
      rehypeCitations(new Set(knownKey ? knownKey.split(",") : [])),
    ],
    [knownKey],
  ) as Options["rehypePlugins"];
  return (
    <ChipContext.Provider value={renderChip}>
      <div className="reply-markdown">
        <ReactMarkdown
          remarkPlugins={REMARK}
          rehypePlugins={rehype}
          components={COMPONENTS}
        >
          {text}
        </ReactMarkdown>
      </div>
    </ChipContext.Provider>
  );
}
