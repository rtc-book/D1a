/**
 * CDC EEM framing (USB Communications Class, Ethernet Emulation Model 1.0),
 * the myRIO's USB network device.
 *
 * Each EEM packet starts with a 16-bit little-endian header. Bit 15 marks a
 * command. For data, bit 14 says whether the CRC is real (we send the sentinel
 * 0xDEADBEEF instead) and bits 0-13 are the length including the 4-byte CRC.
 */

const SENTINEL_CRC = Buffer.from([0xde, 0xad, 0xbe, 0xef]);
const MIN_FRAME = 60;
const ECHO = 0;
const ECHO_RESPONSE = 1;

/** The Ethernet frames in one USB IN transfer, without their CRC. */
export function parseEem(buf: Uint8Array): Buffer[] {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  const frames: Buffer[] = [];
  let i = 0;
  while (i + 2 <= b.length) {
    const header = b.readUInt16LE(i);
    i += 2;
    if (header === 0) continue; // zero-length EEM packet
    if (header & 0x8000) {
      const command = (header >> 11) & 0x7;
      if (command === ECHO || command === ECHO_RESPONSE) i += header & 0x7ff;
      continue;
    }
    const length = header & 0x3fff;
    if (length >= 4 && i + length <= b.length) frames.push(Buffer.from(b.subarray(i, i + length - 4)));
    i += length;
  }
  return frames;
}

/**
 * One USB OUT transfer carrying FRAME. Frames are padded to Ethernet's 60-byte
 * minimum. When the transfer is a multiple of the endpoint's packet size, a
 * zero-length EEM packet ends it, so the device doesn't wait for more.
 */
export function wrapEem(frame: Buffer, maxPacket: number): Buffer {
  const body = frame.length < MIN_FRAME ? Buffer.concat([frame, Buffer.alloc(MIN_FRAME - frame.length)]) : frame;
  const header = Buffer.alloc(2);
  header.writeUInt16LE(body.length + SENTINEL_CRC.length);
  const packet = Buffer.concat([header, body, SENTINEL_CRC]);
  return packet.length % maxPacket === 0 ? Buffer.concat([packet, Buffer.alloc(2)]) : packet;
}
