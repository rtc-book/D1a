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
 * exit code, or with 1223 (ERROR_CANCELLED) if the prompt is canceled.
 * Start-Process joins ArgumentList with spaces, so an argument with a space is
 * put in double quotes.
 */
export function windowsElevated(exe: string, args: string[], options: { hidden?: boolean } = {}): Command {
  const list = args.map((a) => psQuote(/\s/.test(a) ? `"${a}"` : a)).join(',');
  const start = `Start-Process -FilePath ${psQuote(exe)}${list ? ` -ArgumentList ${list}` : ''}${options.hidden ? ' -WindowStyle Hidden' : ''} -Verb RunAs -Wait -PassThru`;
  const cancelled = '$e = $_.Exception; while ($e) { if ($e.NativeErrorCode -eq 1223) { exit 1223 }; $e = $e.InnerException }; exit 1';
  const script = `try { $p = ${start} } catch { ${cancelled} }; exit $p.ExitCode`;
  return { command: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-Command', script] };
}

/**
 * Installs WinUSB for the myRIO with the extension's script
 * windows/install-myrio-driver.ps1, which writes its progress to LOG.
 */
export function windowsDriverInstall(script: string, log: string): Command {
  return windowsElevated('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Log', log], { hidden: true });
}

export interface Outcome {
  ok: boolean;
  message: string;
}

/** What the driver install's exit code means, for the person who clicked. */
export function driverInstallOutcome(code: number): Outcome {
  switch (code) {
    case 0:
      return { ok: true, message: "The myRIO's driver is installed." };
    case 1223:
      return { ok: false, message: "The driver wasn't installed, because Windows' administrator prompt was canceled. Installing it needs an administrator account." };
    case 2:
      return { ok: false, message: "No myRIO that needs a driver is plugged in. Check its USB cable, then try again." };
    default:
      return { ok: false, message: "The driver wasn't installed. The link's log says why." };
  }
}
