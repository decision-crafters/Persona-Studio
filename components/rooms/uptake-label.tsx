import type { PersonaMessageMetadata } from "@/lib/chat/types";
import type { Move, UptakeNote } from "@/lib/chat/uptake-header";

const MOVE_WORDS: Record<Move, string> = {
  "agree-and-extend": "Agrees with",
  challenge: "Challenges",
  concede: "Concedes to",
  clarify: "Asks to clarify",
  answer: "Answers",
};

const NOTE_WORDS: Record<UptakeNote, string> = {
  missing: "Doesn’t say which reply it responds to.",
  incomplete: "Names a reply, but not what it does with it or its point.",
  "unknown-turn": "Names a reply it couldn’t see, or one that isn’t finished.",
  "own-turn": "Names its own reply.",
  "not-in-sequence": "Names a reply from an earlier discussion.",
  "quote-not-found": "Quotes words that aren’t in the reply it names.",
  "unknown-move": "Doesn’t say what it does with the reply in a known way.",
  "restatement-repeats-quote":
    "Repeats the other persona’s words instead of restating them.",
  "too-long": "Quotes or restates more than it may.",
  "unsupported-move":
    "Makes a point without sources of its own; only a question, a request to clarify or a concession counts.",
  "stray-header": "Has a header line in the middle, which wasn’t read.",
  "repeated-header": "Repeated its header; only the first was read.",
  "no-reply-text": "Says which reply it responds to, and nothing else.",
  "correction-not-yours": "Corrects a restatement of someone else’s reply.",
  "correction-not-shown": "Corrects a restatement it wasn’t shown.",
  "correction-unreadable":
    "Tries to correct a restatement, but it can’t be read.",
};

/** 021 FR-013: which reply this one takes up, and why none was recorded. */
export function UptakeLabel({
  metadata,
  authorOf,
  state,
}: {
  metadata: PersonaMessageMetadata;
  /** The author's name of a reply still in the room, or null. */
  authorOf: (messageId: string) => string | null;
  /** FR-011, once the page has it; a reply just finished is unconfirmed. */
  state?: {
    state: "unconfirmed" | "uncorrected" | "corrected";
    correction?: string;
  };
}) {
  const { uptake, uptakeNotes = [], uptakeRaw } = metadata;
  if (!uptake && !uptakeNotes.length) return null;
  const author = uptake ? authorOf(uptake.messageId) : null;
  return (
    <div className="uptake-label">
      {uptake && (
        <>
          <p>
            {MOVE_WORDS[uptake.move]}{" "}
            {author ? (
              <a href={`#reply-${uptake.messageId}`}>{author}’s reply</a>
            ) : (
              "a reply no longer here"
            )}
            : <q>{uptake.quote}</q>
          </p>
          <p>In its words: {uptake.restatement}</p>
          {author && (
            <p>
              {state?.state === "corrected" ? (
                <>
                  {author} corrected this: <q>{state.correction}</q>
                </>
              ) : state?.state === "uncorrected" ? (
                `${author} was shown this and let it stand.`
              ) : (
                `${author} hasn’t confirmed this yet.`
              )}
            </p>
          )}
        </>
      )}
      {uptakeNotes.map((note) => (
        <p key={note}>{NOTE_WORDS[note]}</p>
      ))}
      {!uptake && uptakeRaw && (
        <details>
          <summary>What it wrote</summary>
          <p>{uptakeRaw}</p>
        </details>
      )}
    </div>
  );
}
