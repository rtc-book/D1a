// Test frames shaped like the myRIO's: DHCP requests from its udhcpc client.

export const BOARD_MAC = Buffer.from([0x00, 0x80, 0x2f, 0x11, 0x22, 0x33]);

export function ipChecksum(header: Buffer): number {
  let sum = 0;
  for (let i = 0; i < header.length; i += 2) sum += header.readUInt16BE(i);
  while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16);
  return ~sum & 0xffff;
}

/** A DHCP DISCOVER (1) or REQUEST (3) broadcast by the board. */
export function dhcpRequest(type: 1 | 3, hostname = 'SMU1', xid = 0x12345678): Buffer {
  const options: number[] = [53, 1, type, 12, hostname.length, ...Buffer.from(hostname)];
  if (type === 3) options.push(50, 4, 172, 22, 11, 2, 54, 4, 172, 22, 11, 1);
  options.push(55, 3, 1, 3, 6, 255);
  const bootp = Buffer.alloc(240 + options.length);
  bootp.writeUInt8(1, 0); // op: request
  bootp.writeUInt8(1, 1); // htype: Ethernet
  bootp.writeUInt8(6, 2); // hlen
  bootp.writeUInt32BE(xid, 4);
  BOARD_MAC.copy(bootp, 28);
  bootp.writeUInt32BE(0x63825363, 236);
  Buffer.from(options).copy(bootp, 240);
  const udp = Buffer.alloc(8);
  udp.writeUInt16BE(68, 0);
  udp.writeUInt16BE(67, 2);
  udp.writeUInt16BE(8 + bootp.length, 4);
  const ip = Buffer.alloc(20);
  ip.writeUInt8(0x45, 0);
  ip.writeUInt16BE(20 + 8 + bootp.length, 2);
  ip.writeUInt8(64, 8);
  ip.writeUInt8(17, 9);
  Buffer.from([255, 255, 255, 255]).copy(ip, 16);
  ip.writeUInt16BE(ipChecksum(ip), 10);
  const eth = Buffer.concat([Buffer.alloc(6, 0xff), BOARD_MAC, Buffer.from([0x08, 0x00])]);
  return Buffer.concat([eth, ip, udp, bootp]);
}

/** An ARP request from the board for 172.22.11.1. */
export function arpRequest(): Buffer {
  const eth = Buffer.concat([Buffer.alloc(6, 0xff), BOARD_MAC, Buffer.from([0x08, 0x06])]);
  const arp = Buffer.from([0, 1, 8, 0, 6, 4, 0, 1, ...BOARD_MAC, 172, 22, 11, 2, 0, 0, 0, 0, 0, 0, 172, 22, 11, 1]);
  return Buffer.concat([eth, arp]);
}

/** The DHCP options of a reply frame, by code. */
export function dhcpOptions(frame: Buffer): Map<number, Buffer> {
  const bootp = frame.subarray(14 + 20 + 8);
  const options = new Map<number, Buffer>();
  let i = 240;
  while (i < bootp.length && bootp[i] !== 255) {
    if (bootp[i] === 0) { i++; continue; }
    options.set(bootp[i], bootp.subarray(i + 2, i + 2 + bootp[i + 1]));
    i += 2 + bootp[i + 1];
  }
  return options;
}
