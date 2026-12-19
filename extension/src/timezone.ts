/**
 * The computer's time zone, for the D1a container. The container's own zone is
 * UTC, so the extension, which runs on the computer, writes the computer's zone
 * to the workspace's .myrio/timezone, and the container sets its zone from it
 * (the image's d1a-timezone, D1a.2.15 and later): a build's __TIME__, Python's
 * datetime.now() and the time in a terminal are then the computer's.
 */

/** The file, in the workspace folder. Git ignores .myrio/. */
export const TIMEZONE_FILE = '.myrio/timezone';

/** An IANA zone name, such as America/Los_Angeles, as the container checks it: no "." parts, no leading or doubled "/". */
export function isZoneName(name: string): boolean {
  return /^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)*$/.test(name);
}

/**
 * The text to write for the computer's zone, or undefined if there's nothing
 * to write: the zone isn't a name, or the file (current, undefined if there's
 * none) already says it, exactly. A file that says it any other way (white
 * space, a blank line, a byte-order mark) is written again, so the container
 * never has to guess.
 */
export function timezoneToWrite(zone: string | undefined, current: string | undefined): string | undefined {
  if (zone === undefined || !isZoneName(zone)) return undefined;
  const text = `${zone}\n`;
  return current === text ? undefined : text;
}

/** The computer's zone, as the extension host's ICU knows it. */
export function computerZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}
