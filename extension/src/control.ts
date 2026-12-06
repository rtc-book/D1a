/**
 * The link's control messages, protocol version 1. The container's myrio
 * sends "d1a-link hello <version>"; the reply is
 * "d1a-link ok 1 board=<state>". Every other datagram is an Ethernet frame.
 */

export type BoardState =
  | { kind: 'ready'; hostname: string }
  | { kind: 'none' | 'driver' | 'permission' | 'ni-driver' | 'busy' };

export const PROTOCOL_VERSION = 1;
const PREFIX = Buffer.from('d1a-link ');
const HELLO = Buffer.from('d1a-link hello ');

export function isControl(datagram: Buffer): boolean {
  return datagram.subarray(0, PREFIX.length).equals(PREFIX);
}

/** The state as myrio reads it: ready:<hostname> (no spaces), or the kind. */
export function wireState(s: BoardState): string {
  if (s.kind !== 'ready') return s.kind;
  return `ready:${s.hostname.trim().replace(/\s+/g, '-') || 'myRIO'}`;
}

/** The reply to a hello, or null for any other control message. */
export function controlReply(datagram: Buffer, s: BoardState): Buffer | null {
  if (!datagram.subarray(0, HELLO.length).equals(HELLO)) return null;
  return Buffer.from(`d1a-link ok ${PROTOCOL_VERSION} board=${wireState(s)}\n`);
}
