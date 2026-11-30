/**
 * 021 FR-018: after separate answers, says what Discuss is for, beside the one Discuss
 * button. The live region is always there, so its words are announced when they appear.
 */
export function DiscussSuggestion({ show }: { show: boolean }) {
  return (
    <div role="status">
      {show && (
        <p className="uptake-label">
          Members answered separately. Discuss has them respond to each
          other&apos;s replies.
        </p>
      )}
    </div>
  );
}
