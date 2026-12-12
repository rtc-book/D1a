/** What the status bar shows for each state, and what a click does. */
import type { BoardState } from './control';

export interface Status {
  text: string;
  tooltip: string;
  command: 'd1aLink.showLog' | 'd1aLink.fix';
}

export function statusFor(s: BoardState): Status {
  switch (s.kind) {
    case 'ready':
      return { text: `$(plug) D1a: ${s.hostname}`, tooltip: `The myRIO ${s.hostname} is connected over USB at 172.22.11.2. Click to show the link's log.`, command: 'd1aLink.showLog' };
    case 'none':
      return { text: '$(debug-disconnect) D1a: no board', tooltip: "No myRIO on USB. Check that it's powered on and its USB cable is plugged in. Click to show the link's log.", command: 'd1aLink.showLog' };
    case 'driver':
      return { text: '$(warning) D1a: needs driver', tooltip: "Windows needs a driver for the myRIO, once per computer. Click to install it. Windows asks for an administrator's permission.", command: 'd1aLink.fix' };
    case 'permission':
      return { text: '$(warning) D1a: needs permission', tooltip: 'Linux needs permission for VS Code to use the myRIO, once per computer. Click to set it up.', command: 'd1aLink.fix' };
    case 'ni-driver':
      return { text: '$(info) D1a: NI driver', tooltip: "NI's driver is connected to the myRIO, so the container uses NI's network adapter. Click to show the link's log.", command: 'd1aLink.showLog' };
    case 'busy':
      return { text: '$(warning) D1a: board in use', tooltip: "Another program has the myRIO open. Close it, then run \"D1a: Restart USB Link\". Click to show the link's log.", command: 'd1aLink.showLog' };
  }
}

export function anotherWindow(): Status {
  return {
    text: '$(info) D1a: link is in another window',
    tooltip: 'Another VS Code window is running the USB link to the myRIO. Close that window, then run "D1a: Restart USB Link" here.',
    command: 'd1aLink.showLog',
  };
}

export function usbSupportFailed(): Status {
  return {
    text: '$(error) D1a: USB support failed',
    tooltip: "The extension couldn't load its USB support. Click to show the link's log.",
    command: 'd1aLink.showLog',
  };
}

export function linkFailed(): Status {
  return {
    text: "$(error) D1a: link failed",
    tooltip: "The USB link couldn't start. Click to show the link's log.",
    command: 'd1aLink.showLog',
  };
}
