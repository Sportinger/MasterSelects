/** The part of a WebSocket that the line to a room needs. Every way to reach a room looks like this. */
export interface RoomLine {
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code?: number }) => void) | null;
  send(data: string): void;
  close(code?: number): void;
}
/** Who knocks on the door of a room. */
export interface RoomGreeting { name: string; /** Proves that the same person comes back. */ secret: string; invite: string | null }
export type DialRoom = (greeting: RoomGreeting) => RoomLine;
/** The room turned this device away; trying again is useless. */
export const CLOSE_REFUSED = 4403;
