// Test doubles: a board port fed by the test, and UDP helpers.
import dgram from 'node:dgram';
import type { BoardPort } from '../src/relay';

export class FakeBoard implements BoardPort {
  sent: Buffer[] = [];
  closed = false;
  private queue: Buffer[] = [];
  private ended = false;
  private error?: Error;
  private wake?: () => void;

  /** The board sends FRAME. */
  push(frame: Buffer) { this.queue.push(frame); this.wake?.(); }
  /** The board's frames end normally. */
  end() { this.ended = true; this.wake?.(); }
  /** Reading from the board fails (unplugged, restarted). */
  fail(error: Error) { this.error = error; this.wake?.(); }

  async send(frame: Buffer) { this.sent.push(frame); }
  async close() { this.closed = true; this.end(); }
  async *frames(): AsyncIterable<Buffer> {
    for (;;) {
      const next = this.queue.shift();
      if (next) { yield next; continue; }
      if (this.error) throw this.error;
      if (this.ended) return;
      await new Promise<void>((resolve) => { this.wake = resolve; });
    }
  }
}

export async function udpClient(): Promise<dgram.Socket> {
  const s = dgram.createSocket('udp4');
  await new Promise<void>((resolve) => s.bind(0, '127.0.0.1', resolve));
  return s;
}

/** The next datagram S receives, or undefined after MS milliseconds. */
export function receive(s: dgram.Socket, ms = 500): Promise<Buffer | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { s.off('message', on); resolve(undefined); }, ms);
    const on = (msg: Buffer) => { clearTimeout(timer); s.off('message', on); resolve(msg); };
    s.on('message', on);
  });
}

export async function waitFor(condition: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error('timed out waiting for a condition');
    await new Promise((r) => setTimeout(r, 10));
  }
}
