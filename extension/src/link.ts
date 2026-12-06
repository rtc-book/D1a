/**
 * Keeps the board connected to the relay: finds it, opens it, passes its
 * frames until it goes away (unplugged, restarted, the computer slept), and
 * looks for it again. The relay, and so the container's UDP endpoint, stays
 * up throughout.
 */
import { classifyOpenError } from './board';
import { BoardState, wireState } from './control';
import { BoardPort, Relay } from './relay';

/** Finding and opening the board; board.ts has the real one. */
export interface UsbAccess<D> {
  find(): Promise<D | undefined>;
  name(device: D): string;
  open(device: D): Promise<BoardPort>;
}

export interface LinkOptions<D> {
  relay: Relay;
  usb: UsbAccess<D>;
  platform: NodeJS.Platform;
  log: (line: string) => void;
  /** Called when the state changes. */
  onState: (s: BoardState) => void;
  /** How often to look for the board when it isn't connected. */
  pollMs?: number;
  /** Whether the host has an address on the board's USB network (NI's driver). */
  hostHasNiAddress?: () => boolean;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class LinkController<D> {
  private running = false;
  private loop?: Promise<void>;
  private wake?: () => void;
  private port?: BoardPort;
  private reported?: string;

  constructor(private readonly options: LinkOptions<D>) {
    options.relay.onState = (s) => this.report(s);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.loop = this.run();
  }

  /** Look for the board now, for example on a USB connect event. */
  poke(): void {
    this.wake?.();
  }

  async restart(): Promise<void> {
    await this.stop();
    this.reported = undefined;
    this.start();
  }

  async dispose(): Promise<void> {
    await this.stop();
  }

  private async stop(): Promise<void> {
    this.running = false;
    this.wake?.();
    await this.port?.close().catch(() => {});
    await this.loop;
    this.loop = undefined;
  }

  private report(s: BoardState): void {
    const wire = wireState(s);
    if (wire === this.reported) return;
    this.reported = wire;
    this.options.log(`board state: ${wire}`);
    this.options.onState(s);
  }

  private async run(): Promise<void> {
    const { relay, usb, log } = this.options;
    while (this.running) {
      let device: D | undefined;
      try {
        device = await usb.find();
      } catch (e) {
        log(`can't list USB devices: ${message(e)}`);
      }
      if (!this.running) break;
      if (device === undefined) {
        relay.state = { kind: 'none' };
        await this.sleep();
        continue;
      }
      let port: BoardPort;
      try {
        port = await usb.open(device);
      } catch (e) {
        const kind = classifyOpenError(e, this.options.platform, this.options.hostHasNiAddress?.() ?? false);
        if (relay.state.kind !== kind) log(`found the board but can't open it: ${message(e)}`);
        relay.state = { kind };
        await this.sleep();
        continue;
      }
      if (!this.running) {
        await port.close().catch(() => {});
        break;
      }
      this.port = port;
      const name = usb.name(device);
      log(`connected to ${name}`);
      try {
        await relay.attach(port, name);
        log('board disconnected');
      } catch (e) {
        if (this.running) log(`board disconnected: ${message(e)}`);
      } finally {
        this.port = undefined;
        await port.close().catch(() => {});
      }
    }
  }

  private sleep(): Promise<void> {
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.wake = undefined;
        resolve();
      };
      const timer = setTimeout(done, this.options.pollMs ?? 2000);
      this.wake = done;
    });
  }
}
