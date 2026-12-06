/**
 * One-time setup of the board on this computer, run from the status bar:
 * on Linux, a udev rule so VS Code may open the board; on Windows, the WinUSB
 * driver for the board's network interface. Each needs one administrator
 * prompt. This file builds the commands; extension.ts runs them.
 */

export interface Command {
  command: string;
  args: string[];
}

export const UDEV_RULE = 'SUBSYSTEM=="usb", ATTR{idVendor}=="3923", TAG+="uaccess"';
export const UDEV_RULE_PATH = '/etc/udev/rules.d/70-rtc-book-d1a.rules';

/** pkexec (one password prompt) writes the rule and applies it to boards already plugged in. */
export function linuxFix(rulePath: string = UDEV_RULE_PATH): Command {
  const script = [
    'set -e',
    'mkdir -p "$(dirname "$1")"',
    `printf '%s\\n' "$2" > "$1"`,
    'udevadm control --reload',
    'udevadm trigger --subsystem-match=usb --attr-match=idVendor=3923',
  ].join('\n');
  return { command: 'pkexec', args: ['sh', '-c', script, 'd1a-link-setup', rulePath, UDEV_RULE] };
}

/** A PowerShell single-quoted string. */
const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Runs EXE with ARGS as administrator (one Windows prompt) and exits with its
 * exit code. Start-Process joins ArgumentList with spaces, so an argument
 * with a space is put in double quotes.
 */
export function windowsElevated(exe: string, args: string[]): Command {
  const list = args.map((a) => psQuote(/\s/.test(a) ? `"${a}"` : a)).join(',');
  const script = `$p = Start-Process -FilePath ${psQuote(exe)}${list ? ` -ArgumentList ${list}` : ''} -Verb RunAs -Wait -PassThru; exit $p.ExitCode`;
  return { command: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-Command', script] };
}
