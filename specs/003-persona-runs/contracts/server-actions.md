# Contract: room-run actions and routes (003)

All actions go through `withOwner` and validate their input with zod. They return
`ActionResult` and answer `not_found` while Rooms is off or the room isn't the owner's
(FR-021, FR-022). The route sweep (`tests/integration/route-sweep.test.ts`) covers every
action and route.

## Actions (`lib/server/actions/room-runs.ts`)

| Action          | Input                                                                                      | Result                               | Refusals                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------ | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `startRoomRun`  | `{ roomId, goal (1–1000), limits?: { rounds 1–20, minutes 5–120, tokens 20000–1000000 } }` | `RoomRunDTO` (`queued` or `running`) | `conflict`: an active run or round (`reason: 'room_busy'`); `invalid_input`: fewer than 2 members, or bad limits |
| `stopRoomRun`   | `{ roomId, runId }`                                                                        | `RoomRunDTO` (`ended`, `stopped`)    | `not_found`; `conflict` if it already ended                                                                      |
| `roomRunTyping` | `{ roomId, runId }`                                                                        | `{ typingUntil }`                    | ignored (ok) when the run isn't active; rate-limited to once per 3 s                                             |
| `listRoomRuns`  | `{ roomId, cursor? }`                                                                      | `{ runs: RoomRunDTO[], next? }`      | `not_found`                                                                                                      |

The **owner's input mid-run** is the 002 room message route. While a run is active, the
message is stored and not answered by an owner round (FR-011). It clears `typing_until`, and
the run's next round includes it.

**Approval decisions** use 012's existing decision action (Runs inbox) and 002's room cards.
After recording the decision once, the decision service resumes the run's hook when the
call belongs to an active room run (research R4).

## Routes

- `GET /api/rooms/{roomId}/runs/{runId}/stream`, owner only: server-sent `RoomRunEventDTO`
  events from the engine's progress stream. It ends when the run ends; it's 404 for another
  owner or while Rooms is off.

## Schedules (012, extended)

- `createSchedule` and `updateSchedule` accept `{ target: { kind: 'room', roomId } }` in
  place of a persona. The room must be the owner's, with at least 2 members. The schedule's
  instructions are the run's goal, and the run limits are stored with the schedule.
- The tick claims as before. A room target starts a run with `startKind 'schedule'`, or is
  `skipped` with reason `room_busy`.
