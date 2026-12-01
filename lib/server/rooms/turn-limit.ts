/**
 * How long one speaker's turn may take in an owner's round. It stops, and is saved as
 * stopped, 20 seconds before the route's `maxDuration` (300), so the reply is saved and the
 * round closes instead of being cut off with nothing (#15). Models that think before they
 * write were being cut off at 50 seconds (021, the second trial, 2026-12-01).
 */
export const ROOM_TURN_LIMIT_MS = 280_000;
