/**
 * "1 source", "3 sources": one way to count things in the UI (#191). `many` defaults to
 * `one` + "s"; pass it for irregular words ("reply" → "replies").
 */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
