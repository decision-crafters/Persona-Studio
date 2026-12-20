import type { PersonaMessageMetadata } from "@/lib/chat/types";
import type { Move, UptakeNote } from "@/lib/chat/uptake-header";

const MOVE_WORDS: Record<Move, string> = {
  "agree-and-extend": "Agrees with",
  challenge: "Challenges",
  concede: "Concedes to",
  clarify: "Asks to clarify",
  answer: "Answers",
};

/** Owner-facing notes when a reply does not take up an earlier one as expected. */
export const NOTE_WORDS: Record<UptakeNote, string> = {
  missing: "This reply doesn’t say which earlier reply it is answering.",
  incomplete:
    "This reply names an earlier reply, but doesn’t say what it does with it.",
  "unknown-turn":
    "This reply points to a message that isn’t available in this room.",
  "own-turn": "This reply points to itself instead of an earlier reply.",
  "not-in-sequence":
    "This reply points to a message from an earlier discussion.",
  "quote-not-found": "The quoted words aren’t in the reply it names.",
  "unknown-move":
    "This reply doesn’t say, in a known way, how it uses the earlier reply.",
  "restatement-repeats-quote":
    "It repeats the other persona’s words instead of putting the point in its own words.",
  "too-long": "The quote or restatement is longer than this room allows.",
  "unsupported-move":
    "This reply makes a claim without sources of its own. Here, only a question, a request to clarify, or a concession can do that.",
  "stray-header":
    "A header line appeared in the middle of the reply, so it was ignored.",
  "repeated-header":
    "The reply repeated its header. Only the first one was read.",
  "no-reply-text":
    "This reply names the earlier reply and then says nothing else.",
  "correction-not-yours":
    "It tries to correct a restatement of someone else’s reply.",
  "correction-not-shown": "It tries to correct a restatement it wasn’t shown.",
  "correction-unreadable":
    "It tries to correct a restatement, but the correction can’t be read.",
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
      {uptakeNotes.length > 0 && (
        <details>
          <summary>Why this reply’s opening wasn’t recorded</summary>
          {uptakeNotes.map((note) => (
            <p key={note}>{NOTE_WORDS[note]}</p>
          ))}
        </details>
      )}
      {!uptake && uptakeRaw && (
        <details>
          <summary>What it wrote</summary>
          <p>{uptakeRaw}</p>
        </details>
      )}
    </div>
  );
}
