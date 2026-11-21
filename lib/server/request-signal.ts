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

export function requestSignal(request: Request): AbortSignal {
  const signal = request.signal;
  holders.set(signal, request);
  return signal;
}
