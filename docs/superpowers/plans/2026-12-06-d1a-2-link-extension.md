# RTC Book D1a Link Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the RTC Book D1a Link extension, which connects the myRIO's USB network to the D1a container on macOS, Windows and Linux without NI software. Package it for six platforms.

**Architecture:**
- A host-side ("ui") VS Code extension in `extension/` of the `D1a` repo.
- Pure modules (EEM framing, DHCP, the control protocol) are unit-tested with Node's test runner.
- A relay joins a UDP socket (port 3922) to a "board port". The real board port uses the `usb` package; tests use a fake.
- A link controller handles plug, unplug, errors and states. The extension shows the state in the status bar.
- It's the spike's `tools/myrio-usb.py` rewritten in TypeScript, speaking protocol version 1 from the image plan.

**Tech Stack:**
- TypeScript, VS Code extension API, npm `usb` 3.3.1 (napi-rs; WebUSB-style `UsbDevice`), esbuild, `node --test`, `@vscode/vsce` 4.x.
- Windows: libwdi (the driver installer, Task 7).

**Spec:** `docs/superpowers/specs/2026-12-06-d1a-2-design.md` (sections "The link", "The extension", "Risks").

## Global Constraints

- **Identity:** extension ID `rtc-book.d1a-link`, `name` `d1a-link`, `publisher` `rtc-book`, `displayName` "RTC Book D1a Link", `extensionKind: ["ui"]`.
- **Version:** tracks D1a. `2.0.x` before release `D1a.2.0`; the third number is for extension-only fixes.
- **Board:**
  - vendor `0x3923`;
  - the EEM interface is class 2, subclass 12, protocol 7;
  - host side `172.22.11.1/24`, board `172.22.11.2`;
  - server MAC `02:4d:79:52:49:4f`.
- **DHCP:**
  - answer DISCOVER with OFFER and REQUEST with ACK;
  - yiaddr `172.22.11.2`, server identifier `172.22.11.1`, lease 86400 s, mask `255.255.255.0`;
  - no router or DNS options;
  - sent to broadcast, UDP 67 to 68.
- **EEM:**
  - 16-bit little-endian header;
  - bit 15 marks a command, bit 14 is bmCRC, bits 0 to 13 are the length including the 4-byte CRC;
  - sentinel CRC bytes `de ad be ef`;
  - frames padded to 60 bytes;
  - a zero header (`00 00`) is appended when the transfer length is a multiple of the endpoint's packet size;
  - Echo commands (command 0) carry a payload to skip.
- **Link:** UDP port 3922.
  - Each datagram is one Ethernet frame, except control messages that start with `d1a-link `.
  - Protocol version 1: the reply to `d1a-link hello <v>` is `d1a-link ok 1 board=<state>\n`.
  - States: `ready:<hostname>`, `none`, `driver`, `permission`, `ni-driver`, `busy`. `<hostname>` contains no spaces.
  - Control messages never change the data peer.
- **Listen addresses:**
  - `127.0.0.1` on every platform;
  - on Linux, also the address of `docker0` if it exists, because `host.docker.internal` is the bridge gateway there;
  - setting `d1aLink.listenAddresses` (string array) overrides both.
- **Messages:** status bar text starts with `D1a:`. Log lines go to the Output channel "RTC Book D1a Link". Plain language, saying what to do next.
- **Platforms:** VSIX targets `darwin-arm64`, `darwin-x64`, `win32-x64`, `win32-arm64`, `linux-x64`, `linux-arm64`. Only `darwin-arm64` is tested on hardware so far; the others are marked untested in docs until checked.

## Review Focus

1. **The board restarts or is unplugged while the container is sending:** the link goes to `none`, keeps the UDP socket, and reconnects when the board returns, with no window reload. Covered in Task 4.
2. **Two VS Code windows:** the second can't bind UDP 3922. It shows "D1a: link is in another window", leaves USB alone, and says so in the log. Covered in Task 5.
3. **A frame whose wrapped length is an exact multiple of the packet size (for example 62 bytes with 64-byte packets):** the zero header is appended. Covered in Task 1.
4. **A burst of frames in one USB transfer, with Echo commands and zero headers mixed in:** every frame is delivered in order. Covered in Task 1.
5. **A probe arrives before any board is connected:** the reply is `board=none`, so `myrio` can bring up `myrio0` and say "plug in". Covered in Task 3.

---

### Task 1: Extension scaffold and EEM framing

**Files:**
- Create:
  - `extension/package.json`: identity from Global Constraints; `engines.vscode` `^1.95.0`; `activationEvents: ["onStartupFinished"]`; `main: ./dist/extension.js`; dependency `usb` `3.3.1`; dev dependencies `typescript`, `esbuild`, `@types/vscode`, `@types/node`, `@vscode/vsce`.
    - Scripts: `build` (esbuild bundle, `usb` external), `test` (`tsc -p . && node --test out/test`), `package`.
  - `extension/tsconfig.json`, `extension/.vscodeignore`.
  - `extension/src/eem.ts`, `extension/test/eem.test.ts`.

**Interfaces:**
- Produces:
  - `parseEem(buf: Uint8Array): Buffer[]`: the Ethernet frames in one USB IN transfer, without their CRC.
  - `wrapEem(frame: Buffer, maxPacket: number): Buffer`: one OUT transfer.

- [ ] **Step 1: Write `test/eem.test.ts`:**
  - `wrapEem` of a 42-byte frame (packet size 512): length 66. Header `40 00`, the frame, 18 zero bytes, then `de ad be ef`.
  - `wrapEem` of a 58-byte frame (packet size 64): padding makes it 60. 2 + 60 + 4 = 66, not a multiple of 64, so nothing is appended.
  - `wrapEem` of a 122-byte frame (packet size 64): 2 + 122 + 4 = 128, so it ends `00 00`.
  - `parseEem` of two wrapped frames, plus a zero header, plus an Echo command (`0x8003` with 3 payload bytes) between them: the two frames, in order.
  - `parseEem` of a header claiming more bytes than remain: no frame, no throw.
  - `parseEem(wrapEem(f, 512))` gives back `f` padded to 60.
- [ ] **Step 2: Run `npm test` in `extension/`.** Expected: FAIL, because `eem.ts` doesn't exist.
- [ ] **Step 3: Implement `eem.ts` from the spike's `eem_frames` and `eem_wrap`.** Then run `npm install`. Expected: `package-lock.json` pins `usb` 3.3.1.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit:** `D1a.2 link: extension scaffold and EEM framing`.

### Task 2: DHCP replies

**Files:**
- Create: `extension/src/dhcp.ts`, `extension/test/dhcp.test.ts`, `extension/test/frames.ts` (a builder for DHCP DISCOVER and REQUEST frames like the board's: BOOTP over UDP 68 to 67 from 0.0.0.0, option 53, option 12 hostname `SMU1`, option 50 requested address).

**Interfaces:**
- Produces: `dhcpReply(frame: Buffer): { reply: Buffer; kind: 'offer' | 'ack'; hostname?: string } | null`, where `hostname` is option 12 from the request. Also `HOST_IP`, `BOARD_IP`.

- [ ] **Step 1: Write `test/dhcp.test.ts`.** For a DISCOVER:
  - kind `offer`;
  - destination MAC `ff:ff:ff:ff:ff:ff`;
  - source MAC `02:4d:79:52:49:4f`;
  - IPv4 header checksum verifies;
  - UDP 67 to 68;
  - BOOTP op 2;
  - xid and chaddr echoed;
  - yiaddr `172.22.11.2`;
  - options 53=2, 54=`172.22.11.1`, 51=86400, 1=`255.255.255.0`, no option 3 or 6;
  - `hostname` is `SMU1`.

  A REQUEST gives kind `ack` with 53=5. An ARP frame, a DHCP reply (op 2) and a truncated frame each give `null`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `dhcp.ts` from the spike's `dhcp_reply`, adding option 12 parsing.**
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit:** `D1a.2 link: DHCP replies`.

### Task 3: Control protocol and relay

**Files:**
- Create: `extension/src/control.ts`, `extension/src/relay.ts`, `extension/test/relay.test.ts`.

**Interfaces:**
- Produces:
  - `type BoardState = { kind: 'ready'; hostname: string } | { kind: 'none' | 'driver' | 'permission' | 'ni-driver' | 'busy' }`.
  - `wireState(s: BoardState): string`: hostnames with spaces get `-`.
  - `controlReply(datagram: Buffer, s: BoardState): Buffer | null`: the reply for `d1a-link hello <v>`, or `null` for other control messages.
  - `interface BoardPort { send(frame: Buffer): Promise<void>; frames(): AsyncIterable<Buffer>; close(): Promise<void> }`.
  - `class Relay`:
    - `new Relay({ addresses: string[], port: number, log: (line: string) => void })`;
    - `start(): Promise<void>`, which rejects with code `EADDRINUSE` if any address is taken;
    - `attach(board: BoardPort): Promise<void>`, which resolves when the board's frames end;
    - `state: BoardState` (getter and setter);
    - `close(): Promise<void>`.
  - The relay:
    - answers DHCP itself, and sets `state` to `ready` with the request's hostname on ACK;
    - sends board frames to the last data peer;
    - answers control messages from any address without changing the peer.

- [ ] **Step 1: Write `test/relay.test.ts`.** Use real UDP sockets on 127.0.0.1 with port 0, and a fake `BoardPort` backed by arrays.
  - Hello before any board: the reply is `d1a-link ok 1 board=none\n`.
  - Hello from a second socket while a first socket is the data peer: the first stays the peer, so the next board frame goes to the first.
  - A data datagram reaches `board.send`.
  - A DISCOVER from the board goes back to the board as an OFFER and never reaches the peer.
  - After REQUEST and ACK, `state` is `ready:SMU1`.
  - A second `Relay` on the same port rejects with `EADDRINUSE`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `control.ts` and `relay.ts` with `node:dgram`.** Use one socket per address, all sharing the peer and state.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit:** `D1a.2 link: control protocol and UDP relay`.

### Task 4: USB board port and link controller

**Files:**
- Create: `extension/src/board.ts`, `extension/src/link.ts`, `extension/test/link.test.ts`.

**Interfaces:**
- Consumes: `Relay`, `BoardPort`, `BoardState` from Task 3.
- Produces:
  - `findBoard(): Promise<UsbDevice | undefined>`: the first device with vendor `0x3923` and an EEM interface.
  - `openBoard(dev: UsbDevice, platform: NodeJS.Platform): Promise<BoardPort>`: open, then detach the kernel driver on Linux, then claim, with a read loop of 16384-byte `transferIn`.
  - `classifyOpenError(err: unknown, platform: NodeJS.Platform, hostHasNiAddress: boolean): BoardState['kind']`:
    - access denied on Linux gives `permission`;
    - on Windows, `ni-driver` when the host already has an address in `172.22.11.0/24`, otherwise `driver`;
    - anything else gives `busy`.
  - `class LinkController`:
    - `new LinkController({ relay, usb: { find, open }, platform, log, onState })`;
    - `start()`, `restart()`, `dispose()`.
  - The controller:
    - looks for the board every 2 s and on the `usb` connect event;
    - sets `none` when there's no board and on read errors (unplug, restart, sleep);
    - reopens the board when it returns;
    - keeps the relay running throughout.

- [ ] **Step 1: Write `test/link.test.ts`** against a fake `usb` (`find` and `open` controlled by the test) and a real `Relay`.
  - No board: the state is `none`.
  - The board appears: `open` is called, and after an ACK the state is `ready:SMU1`.
  - The board port's frames end with an error: the state is `none` within 3 s and `find` is polled again.
  - The board returns: it's reopened and `ready` again, with the same `Relay` (same port).
  - `open` throws access denied on `linux`: the state is `permission`, and polling continues.
  - `classifyOpenError` cases for `win32` with and without a `172.22.11.x` host address.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `board.ts` and `link.ts`.**
  - `board.ts` uses `usb`'s `nativeTransferIn`/`transferOut` with the endpoint numbers from the EEM interface, and `os.networkInterfaces()` for the `172.22.11.x` check.
  - Leave `board.ts` itself to the hardware check in Task 6; the controller logic is unit-tested.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit:** `D1a.2 link: USB board port and reconnecting link controller`.

### Task 5: VS Code integration

**Files:**
- Create: `extension/src/extension.ts`, `extension/README.md` (the Marketplace page: what it does, platforms, the states and what to do for each), `extension/CHANGELOG.md`.
- Modify: `extension/package.json`:
  - commands `d1aLink.showLog` "D1a: Show Link Log", `d1aLink.restart` "D1a: Restart USB Link", `d1aLink.fix` "D1a: Set Up the Board on This Computer";
  - settings `d1aLink.listenAddresses` and `d1aLink.enabled` (default `true`).

**Interfaces:**
- Consumes: `LinkController`, `Relay` from Tasks 3 and 4.
- Produces:
  - `activate(ctx)`: runs the link when `vscode.env.remoteName === 'dev-container'` and the workspace's `.devcontainer/devcontainer.json` mentions `ghcr.io/rtc-book/d1a` (read through `vscode.workspace.fs`), or when the user runs `d1aLink.restart`.
  - The status bar item shows:
    - `D1a: no board`;
    - `D1a: <hostname>`;
    - `D1a: needs driver`;
    - `D1a: needs permission`;
    - `D1a: NI driver`;
    - `D1a: link is in another window`.
  - Clicking runs `d1aLink.fix` for the problem states and `d1aLink.showLog` otherwise.
  - `EADDRINUSE` from `relay.start()` gives the "another window" state, with no USB access.

- [ ] **Step 1: Add `test/listen.test.ts` for `listenAddresses(platform, interfaces, setting)`, a pure function in `src/relay.ts`:**
  - darwin gives `['127.0.0.1']`;
  - linux with `docker0` at `172.17.0.1` gives both;
  - a setting overrides.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `listenAddresses` and `extension.ts`.** `d1aLink.fix` explains the platform's step for now: Windows driver and Linux permission land in Task 7.
- [ ] **Step 4: Run `npm test` and `npm run build`.** Expected: PASS; `dist/extension.js` exists.
- [ ] **Step 5: Commit:** `D1a.2 link: status bar, commands and activation`.

### Task 6: Package and check on macOS with the board

**Files:**
- Create: `extension/scripts/package.sh TARGET`. It runs `npm ci --omit=dev --os=<os> --cpu=<cpu>` into a staging copy, then `vsce package --target TARGET`. It checks that the VSIX contains exactly one `@node-usb/usb-*` package, the one matching `TARGET`.

- [ ] **Step 1: Run `extension/scripts/package.sh darwin-arm64`.** Expected: `d1a-link-darwin-arm64-2.0.0.vsix`, whose `unzip -l` lists `@node-usb/usb-darwin-arm64` and no other `@node-usb` package.
- [ ] **Step 2: Install it with `code --install-extension`, stop the spike's helper, and open the fixture workspace in its container.** Expected:
  - the status bar reads `D1a: no board`, then the board's name once it's plugged in;
  - `test/hardware/run.sh` passes as it did with the spike's helper.
- [ ] **Step 3: Unplug and replug the board during `myrio run sleeper`.** Expected: the run ends with "lost the connection", the status bar returns to the board's name within 40 s, and the next `myrio run` works.
- [ ] **Step 4: Record the results in the spec's risk table ("Node's usb package misbehaves inside VS Code") and commit:** `D1a.2 link: macOS package and hardware check`.

### Task 7: Windows driver and Linux permission

**Files:**
- Create:
  - `extension/native/wdi/`: the build of `wdi-simple` from libwdi v1.5.1 source in CI, for x64 and arm64. It sets the WinUSB driver for vendor `0x3923`, product `0x762f`, interface of the EEM function.
  - `extension/src/fix.ts`, `extension/test/fix.test.ts`.
- Produces:
  - `fixCommand(platform)`:
    - win32: before running, tells the student that this replaces NI's driver for the board, and how to undo it (Device Manager → the device → Uninstall device → Delete the driver software). It then runs `wdi-simple.exe` elevated through `Start-Process -Verb RunAs` (one prompt).
    - linux: runs `pkexec sh -c` to write `/etc/udev/rules.d/70-rtc-book-d1a.rules` with `SUBSYSTEM=="usb", ATTR{idVendor}=="3923", TAG+="uaccess"`, then `udevadm control --reload` and `udevadm trigger`.
    - darwin: says nothing is needed.

- [ ] **Step 1: Write `test/fix.test.ts` for the pure parts:** the udev rule text, and the PowerShell command line (path quoting with spaces).
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `fix.ts` and the `wdi-simple` build script.** Run it in CI only: `windows-latest` and `windows-11-arm` with MSVC.
- [ ] **Step 4: Run `npm test`.** Expected: PASS. Windows and Linux behavior is checked by hand in the test matrix.
- [ ] **Step 5: Commit:** `D1a.2 link: driver install on Windows, permission on Linux`.

### Task 8: CI for the extension

**Files:**
- Create: `.github/workflows/extension.yml`.

- [ ] **Step 1: Write the workflow.**
  - On push and pull request: `npm ci`, `npm test`, `npm run build`.
  - Then a matrix over the six targets runs `scripts/package.sh` (win32 targets take the `wdi-simple.exe` artifact) and uploads each VSIX as an artifact.
  - On tags `D1a.2.*`: `vsce publish --packagePath` for each, with secret `VSCE_PAT`. Skip the publish step when the secret is absent.
- [ ] **Step 2: Lint with actionlint, run through Docker.** Expected: no errors.
- [ ] **Step 3: Commit, push `D1a.2`, and watch the run.** Expected: six VSIX artifacts.
