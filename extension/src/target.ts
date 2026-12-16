/**
 * Where labs run: on the myRIO or on the T1a twin, the simulated target system
 * in the container. The setting is the workspace's .myrio/target, which the
 * command myrio target also reads and writes.
 */
export type Target = 'board' | 'twin' | 'unknown';

/** The setting's file, in the workspace folder. */
export const TARGET_FILE = '.myrio/target';

/** The twin in the container. Images before D1a.2.6 don't have it. */
export const TWIN_IN_IMAGE = '/opt/d1a/twin/twin-server';

export interface TargetStatus {
  text: string;
  tooltip: string;
  /** Shown on the theme's warning color. */
  warning: boolean;
}

/** The target in the file's text, or undefined if there's no file. Read as myrio reads it: white space doesn't count. */
export function parseTarget(text: string | undefined): Target {
  const target = (text ?? '').replace(/\s/g, '');
  if (target === '' || target === 'board') return 'board';
  return target === 'twin' ? 'twin' : 'unknown';
}

/** What a click chooses. */
export function otherTarget(target: Target): 'board' | 'twin' {
  return target === 'board' ? 'twin' : 'board';
}

export function targetStatus(target: Target): TargetStatus {
  switch (target) {
    case 'board':
      return {
        text: '$(circuit-board) Runs on: myRIO',
        tooltip: 'Labs run and debug on the myRIO. Click to run them on the T1a twin, a simulated target system, instead.',
        warning: false,
      };
    case 'twin':
      return {
        text: '$(beaker) Runs on: T1a twin',
        tooltip: 'Labs run and debug on the T1a twin, a simulated target system, not on the myRIO. Click to run them on the myRIO instead.',
        warning: true,
      };
    case 'unknown':
      return {
        text: '$(warning) Runs on: ?',
        tooltip: `The workspace's ${TARGET_FILE} holds something other than twin or board, so labs don't run. Click to run them on the myRIO.`,
        warning: true,
      };
  }
}
