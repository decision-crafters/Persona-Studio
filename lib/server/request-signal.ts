/**
 * A request's abort signal that stays connected for as long as it is used.
 *
 * In Node, `new Request(url, { signal })` gives the request its own signal, which follows
 * the one passed in through an internal controller that only the Request object keeps
 * alive. Once the Request is garbage-collected, an abort no longer reaches its signal.
 * A streamed reply outlives the handler that received the request, so a Stop could be
 * lost and the reply saved as complete (seen as a flaky chat-abort test on CI;
 * reproduced with `node --expose-gc`).
 *
 * Holding the request in a WeakMap keyed by its signal keeps it alive exactly as long as
 * something (the model stream) still holds the signal.
 */
const holders = new WeakMap<AbortSignal, Request>();

export function requestSignal(
  request: Request,
  opts: { timeoutMs?: number } = {},
): AbortSignal {
  // With a time limit (#15): also abort shortly before the platform ends the function,
  // so the reply is saved as stopped instead of being cut off with nothing saved. The
  // combined signal only weakly follows its sources, so the request is held against it.
  const signal =
    opts.timeoutMs === undefined
      ? request.signal
      : AbortSignal.any([request.signal, AbortSignal.timeout(opts.timeoutMs)]);
  holders.set(signal, request);
  return signal;
}
