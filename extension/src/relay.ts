/**
 * Joins the board's Ethernet frames to the container over UDP. Datagrams from
 * the container go to the board; the board's frames go to the last address
 * that sent data (the container's socat). The relay answers the board's DHCP
 * itself, and answers control messages from any address.
 */
import dgram from 'node:dgram';
import { BoardState, controlReply, isControl } from './control';
import { dhcpReply } from './dhcp';

/** The board's network device: Ethernet frames in and out. */
export interface BoardPort {
  send(frame: Buffer): Promise<void>;
  /** The board's frames, ending when the board goes away (an error, for an unplug). */
  frames(): AsyncIterable<Buffer>;
  close(): Promise<void>;
}

export interface RelayOptions {
  addresses: string[];
  port: number;
  log: (line: string) => void;
}

export class Relay {
  /** Called whenever the state is set, such as when a DHCP request names the board. */
  onState?: (s: BoardState) => void;
  private current: BoardState = { kind: 'none' };
  private sockets: dgram.Socket[] = [];
  private peer?: { socket: dgram.Socket; address: string; port: number };
  private board?: BoardPort;

  constructor(private readonly options: RelayOptions) {}

  /** The board's state, which control replies report. */
  get state(): BoardState {
    return this.current;
  }

  set state(s: BoardState) {
    this.current = s;
    this.onState?.(s);
  }

  /** Listen on every address. Rejects (code EADDRINUSE when taken) if any can't be used. */
  async start(): Promise<void> {
    try {
      for (const address of this.options.addresses) {
        const socket = dgram.createSocket({ type: 'udp4', reuseAddr: false });
        this.sockets.push(socket);
        await new Promise<void>((resolve, reject) => {
          socket.once('error', reject);
          socket.bind(this.options.port, address, () => { socket.off('error', reject); resolve(); });
        });
        socket.on('message', (msg, rinfo) => this.fromContainer(socket, msg, rinfo));
        socket.on('error', (err) => this.options.log(`UDP error on ${address}: ${err.message}`));
      }
    } catch (err) {
      await this.close();
      throw err;
    }
    this.options.log(`listening for the container on ${this.options.addresses.join(', ')} port ${this.boundPort}`);
  }

  /** The UDP port listened on (the first socket's, when the configured port is 0). */
  get boundPort(): number {
    return this.sockets[0]?.address().port ?? this.options.port;
  }

  /**
   * Pass frames between BOARD and the container until the board's frames end.
   * NAME (from the USB product name, see boardName) stands for the board until
   * its DHCP request gives its host name.
   */
  async attach(board: BoardPort, name: string): Promise<void> {
    this.board = board;
    this.state = { kind: 'ready', hostname: name };
    try {
      for await (const frame of board.frames()) {
        const dhcp = dhcpReply(frame);
        if (dhcp) {
          this.options.log(`DHCP ${dhcp.kind}: board${dhcp.hostname ? ` ${dhcp.hostname}` : ''} is 172.22.11.2`);
          if (dhcp.hostname) this.state = { kind: 'ready', hostname: dhcp.hostname };
          await board.send(dhcp.reply);
          continue;
        }
        const peer = this.peer;
        if (peer) peer.socket.send(frame, peer.port, peer.address);
      }
    } finally {
      if (this.board === board) {
        this.board = undefined;
        this.state = { kind: 'none' };
      }
    }
  }

  async close(): Promise<void> {
    const sockets = this.sockets;
    this.sockets = [];
    await Promise.all(sockets.map((s) => new Promise<void>((resolve) => {
      try { s.close(() => resolve()); } catch { resolve(); }
    })));
  }

  private fromContainer(socket: dgram.Socket, msg: Buffer, rinfo: dgram.RemoteInfo) {
    if (isControl(msg)) {
      const reply = controlReply(msg, this.state);
      if (reply) socket.send(reply, rinfo.port, rinfo.address);
      return;
    }
    if (!this.peer || this.peer.address !== rinfo.address || this.peer.port !== rinfo.port) {
      this.options.log(`container connected from ${rinfo.address}:${rinfo.port}`);
      this.peer = { socket, address: rinfo.address, port: rinfo.port };
    }
    this.board?.send(msg).catch((err: Error) => this.options.log(`can't send to the board: ${err.message}`));
  }
}

/**
 * Where to listen for the container: loopback, where Docker Desktop delivers
 * traffic for host.docker.internal; on Linux also docker0's address, which is
 * host.docker.internal there. The setting d1aLink.listenAddresses overrides.
 */
export function listenAddresses(
  platform: NodeJS.Platform,
  interfaces: NodeJS.Dict<import('node:os').NetworkInterfaceInfo[]>,
  setting: string[] | undefined,
): string[] {
  if (setting && setting.length > 0) return setting;
  const addresses = ['127.0.0.1'];
  if (platform === 'linux') {
    const bridge = interfaces['docker0']?.find((a) => a.family === 'IPv4');
    if (bridge) addresses.push(bridge.address);
  }
  return addresses;
}
