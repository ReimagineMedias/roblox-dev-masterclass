import type { ChallengeState } from "./progress";

type Level = 1 | 2 | 3;

export function canSelfCheck(level: Level, test?: string, runId?: string): boolean {
  return level < 3 && !test && !runId;
}

export function creditChallenge(state: ChallengeState, level: Level, via?: ChallengeState["via"]): void {
  if (state.passed) return;
  state.passed = true;
  state.xp = level * 25;
  state.at = new Date().toISOString();
  state.via = via;
}
