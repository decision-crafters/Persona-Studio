/** Output of every parser: the full extracted-text snapshot plus labelled sections. */
export type ParsedSection = {
  /** Offsets into `ParsedDoc.text`. */
  start: number;
  end: number;
  page?: number;
  headingPath?: string[];
};
export type ParsedDoc = {
  title?: string;
  text: string;
  sections: ParsedSection[];
};

/** A deterministic failure: the source is marked failed with this reason and not retried. */
export class IngestError extends Error {
  readonly deterministic = true;
}
