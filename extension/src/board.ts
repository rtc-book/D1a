/**
 * The myRIO's USB network device, through the `usb` package (WebUSB-style).
 * The board has vendor ID 0x3923 (National Instruments) and a CDC EEM
 * interface: class 2, subclass 12, protocol 7.
 */
import os from 'node:os';
import type { BoardState } from './control';
import { parseEem, wrapEem } from './eem';
import type { UsbAccess } from './link';
import type { BoardPort } from './relay';

/**
 * The board's name for the status bar, from its USB product name, such as
 * "NI myRIO-1900 [SMU1]": the host name in brackets, which the board's DHCP
 * request gives later, so the name doesn't change then.
 */
export function boardName(productName: string | null | undefined): string {
  if (productName == null) return 'myRIO';
  return /\[([^\]]+)\]\s*$/.exec(productName)?.[1] ?? productName;
}

export const NI_VENDOR = 0x3923;
type Problem = Exclude<BoardState['kind'], 'ready' | 'none'>;

/** Why the board couldn't be opened, as a state the container and status bar explain. */
export function classifyOpenError(err: unknown, platform: NodeJS.Platform, hostHasNiAddress: boolean): Problem {
  const text = err instanceof Error ? err.message : String(err);
  if (/busy|in use/i.test(text)) return 'busy';
  if (platform === 'linux') return /permission|access|denied|os error 13|EACCES/i.test(text) ? 'permission' : 'busy';
  if (platform === 'win32') return hostHasNiAddress ? 'ni-driver' : 'driver';
  return 'busy';
}

/** Whether the host has an address on the board's USB network, as NI's driver gives it. */
export function hostHasNiAddress(): boolean {
  return Object.values(os.networkInterfaces()).some((addresses) =>
    (addresses ?? []).some((a) => a.family === 'IPv4' && a.address.startsWith('172.22.11.')));
}

interface Eem {
  configurationValue: number;
  interfaceNumber: number;
  inEndpoint: USBEndpoint;
  outEndpoint: USBEndpoint;
}

function findEem(device: USBDevice): Eem | undefined {
  for (const configuration of device.configurations) {
    for (const intf of configuration.interfaces) {
      for (const alt of intf.alternates) {
        if (alt.interfaceClass !== 2 || alt.interfaceSubclass !== 12 || alt.interfaceProtocol !== 7) continue;
        const inEndpoint = alt.endpoints.find((e) => e.direction === 'in' && e.type === 'bulk');
        const outEndpoint = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
        if (inEndpoint && outEndpoint) {
          return { configurationValue: configuration.configurationValue, interfaceNumber: intf.interfaceNumber, inEndpoint, outEndpoint };
        }
      }
    }
  }
  return undefined;
}

class UsbBoardPort implements BoardPort {
  private closed = false;
  private sending: Promise<unknown> = Promise.resolve();

  constructor(private readonly device: USBDevice, private readonly eem: Eem) {}

  send(frame: Buffer): Promise<void> {
    // One transfer at a time, in order.
    const next = this.sending.then(() =>
      this.device.transferOut(this.eem.outEndpoint.endpointNumber, wrapEem(frame, this.eem.outEndpoint.packetSize)));
    this.sending = next.catch(() => {});
    return next.then(() => {});
  }

  async *frames(): AsyncIterable<Buffer> {
    const endpoint = this.eem.inEndpoint.endpointNumber;
    while (!this.closed) {
      const result = await this.device.transferIn(endpoint, 16384);
      if (result.status === 'stall') {
        await this.device.clearHalt('in', endpoint);
        continue;
      }
      if (result.data) yield* parseEem(new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength));
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.device.releaseInterface(this.eem.interfaceNumber).catch(() => {});
    await this.device.close().catch(() => {});
  }
}

/** A myRIO that Windows has no driver for: it's connected, but the `usb` package can't list it. */
export class DriverlessBoard {
  constructor(readonly productName: string | null) {}
}

const MYRIO_1900 = '762F';

/**
 * The myRIO in the output of `pnputil /enum-devices /connected`, if one is
 * connected. Each device is a block of lines; the labels are in the
 * computer's language, but the instance ID isn't. The board's own entry has
 * an instance ID of USB\VID_3923&PID_xxxx\<serial>, and the line after it is
 * its description, the USB product name. Its interfaces' entries have &MI_.
 */
export function findDriverlessBoard(output: string): DriverlessBoard | undefined {
  for (const block of output.split(/\r?\n\s*\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const i = lines.findIndex((l) => /USB\\VID_3923&PID_[0-9A-F]{4}\\/i.test(l));
    if (i < 0) continue;
    const pid = /PID_([0-9A-F]{4})/i.exec(lines[i])![1].toUpperCase();
    const description = /:\s*(.*\S)\s*$/.exec(lines[i + 1] ?? '')?.[1] ?? null;
    if (pid === MYRIO_1900 || /myRIO/i.test(description ?? '')) return new DriverlessBoard(description);
  }
  return undefined;
}

function listConnected(): Promise<string> {
  const { execFile } = require('node:child_process') as typeof import('node:child_process');
  return new Promise((resolve, reject) => {
    execFile('pnputil.exe', ['/enum-devices', '/connected'], { timeout: 15000, windowsHide: true, maxBuffer: 16 << 20 },
      (error, stdout) => (error ? reject(error) : resolve(stdout)));
  });
}

export interface BoardsDeps {
  getDevices: () => Promise<USBDevice[]>;
  /** The output of `pnputil /enum-devices /connected` (Windows). */
  listConnected: () => Promise<string>;
  now: () => number;
}

/** pnputil takes a moment, so while no board is found it runs at most this often. */
const PNPUTIL_EVERY_MS = 5000;

export type Board = USBDevice | DriverlessBoard;

/** The real USB access. Loads the native `usb` module on first use. */
export class UsbBoards implements UsbAccess<Board> {
  private readonly deps: BoardsDeps;
  private pnputilAt?: number;
  private driverless?: DriverlessBoard;

  constructor(private readonly platform: NodeJS.Platform, deps: Partial<BoardsDeps> = {}) {
    this.deps = {
      getDevices: () => (require('usb') as typeof import('usb')).usb.getDevices(),
      listConnected,
      now: Date.now,
      ...deps,
    };
  }

  async find(): Promise<Board | undefined> {
    const devices = await this.deps.getDevices();
    const device = devices.find((d) => d.vendorId === NI_VENDOR && findEem(d) !== undefined);
    if (device || this.platform !== 'win32') return device;
    const now = this.deps.now();
    if (this.pnputilAt === undefined || now - this.pnputilAt >= PNPUTIL_EVERY_MS) {
      this.pnputilAt = now;
      this.driverless = await this.deps.listConnected().then(findDriverlessBoard, () => undefined);
    }
    return this.driverless;
  }

  name(device: Board): string {
    return boardName(device.productName);
  }

  async open(device: Board): Promise<BoardPort> {
    if (device instanceof DriverlessBoard) throw new Error('Windows has no driver for the myRIO');
    const eem = findEem(device);
    if (!eem) throw new Error('the device has no CDC EEM interface');
    await device.open();
    try {
      if (device.configuration?.configurationValue !== eem.configurationValue) {
        await device.selectConfiguration(eem.configurationValue);
      }
      if (this.platform === 'linux') {
        // Linux's cdc_eem driver claims the board; take it over.
        const native = device as USBDevice & { detachKernelDriver?: (n: number) => Promise<void> };
        await native.detachKernelDriver?.(eem.interfaceNumber).catch(() => {});
      }
      await device.claimInterface(eem.interfaceNumber);
    } catch (e) {
      await device.close().catch(() => {});
      throw e;
    }
    return new UsbBoardPort(device, eem);
  }

  /** Call ON_CONNECT when a USB device is plugged in. */
  watch(onConnect: () => void): () => void {
    const { usb } = require('usb') as typeof import('usb');
    usb.addEventListener('connect', onConnect);
    return () => usb.removeEventListener('connect', onConnect);
  }
}
