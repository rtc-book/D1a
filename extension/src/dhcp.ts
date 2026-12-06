/**
 * A DHCP server for one client: the myRIO on USB. The board asks for an
 * address when its USB network comes up; it gets 172.22.11.2, and the host
 * side is 172.22.11.1. No router or DNS: the board is reached only from the
 * container.
 */

export const HOST_IP = Buffer.from([172, 22, 11, 1]);
export const BOARD_IP = Buffer.from([172, 22, 11, 2]);
export const SERVER_MAC = Buffer.from([0x02, 0x4d, 0x79, 0x52, 0x49, 0x4f]); // locally administered
const LEASE_SECONDS = 86400;
const MAGIC_COOKIE = 0x63825363;
const DISCOVER = 1, OFFER = 2, REQUEST = 3, ACK = 5;

export interface DhcpReply {
  reply: Buffer;
  kind: 'offer' | 'ack';
  /** The board's host name, from the request's option 12, if it sent one. */
  hostname?: string;
}

function checksum(header: Buffer): number {
  let sum = 0;
  for (let i = 0; i < header.length; i += 2) sum += header.readUInt16BE(i);
  while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16);
  return ~sum & 0xffff;
}

/** The reply to a DHCP DISCOVER or REQUEST from the board, or null for any other frame. */
export function dhcpReply(frame: Buffer): DhcpReply | null {
  if (frame.length < 282 || frame.readUInt16BE(12) !== 0x0800 || frame[23] !== 17) return null;
  const udp = 14 + (frame[14] & 0x0f) * 4;
  if (frame.length < udp + 8 + 240 || frame.readUInt16BE(udp + 2) !== 67) return null;
  const bootp = frame.subarray(udp + 8);
  if (bootp[0] !== 1 || bootp.readUInt32BE(236) !== MAGIC_COOKIE) return null;

  let type: number | undefined;
  let hostname: string | undefined;
  for (let i = 240; i < bootp.length && bootp[i] !== 255; ) {
    if (bootp[i] === 0) { i++; continue; }
    if (i + 2 > bootp.length) break;
    const code = bootp[i], length = bootp[i + 1];
    const value = bootp.subarray(i + 2, i + 2 + length);
    if (code === 53) type = value[0];
    if (code === 12) hostname = value.toString('latin1');
    i += 2 + length;
  }
  const replyType = type === DISCOVER ? OFFER : type === REQUEST ? ACK : undefined;
  if (replyType === undefined) return null;

  const lease = Buffer.alloc(4);
  lease.writeUInt32BE(LEASE_SECONDS);
  const options = Buffer.concat([
    Buffer.from([53, 1, replyType]),
    Buffer.from([54, 4]), HOST_IP,
    Buffer.from([51, 4]), lease,
    Buffer.from([1, 4, 255, 255, 255, 0]),
    Buffer.from([255]),
  ]);
  let reply = Buffer.concat([
    Buffer.from([2, 1, 6, 0]), bootp.subarray(4, 8), // op, htype, hlen, hops, xid
    Buffer.alloc(2), bootp.subarray(10, 12), // secs, flags
    Buffer.alloc(4), BOARD_IP, HOST_IP, Buffer.alloc(4), // ciaddr, yiaddr, siaddr, giaddr
    bootp.subarray(28, 44), Buffer.alloc(192), // chaddr, sname, file
    Buffer.from([0x63, 0x82, 0x53, 0x63]), options,
  ]);
  if (reply.length < 300) reply = Buffer.concat([reply, Buffer.alloc(300 - reply.length)]);

  const udpHeader = Buffer.alloc(8);
  udpHeader.writeUInt16BE(67, 0);
  udpHeader.writeUInt16BE(68, 2);
  udpHeader.writeUInt16BE(8 + reply.length, 4);
  const ip = Buffer.alloc(20);
  ip.writeUInt8(0x45, 0);
  ip.writeUInt16BE(20 + 8 + reply.length, 2);
  ip.writeUInt8(64, 8);
  ip.writeUInt8(17, 9);
  HOST_IP.copy(ip, 12);
  Buffer.from([255, 255, 255, 255]).copy(ip, 16);
  ip.writeUInt16BE(checksum(ip), 10);
  const ethernet = Buffer.concat([Buffer.alloc(6, 0xff), SERVER_MAC, Buffer.from([0x08, 0x00])]);
  return {
    reply: Buffer.concat([ethernet, ip, udpHeader, reply]),
    kind: replyType === OFFER ? 'offer' : 'ack',
    hostname,
  };
}
