import type { State, StudioConfig } from "./contract.js";
import type { NavigatorWords } from "./words.js";

export const states = ["written", "deduced", "unknown", "contested", "replaced"] as const;

export function normalizeState(input: { state?: string; rawState?: string }): { state: State; rawState?: string } {
  const word = input.state;
  if (word === undefined) return { state: "unknown" };
  if (!states.includes(word as State)) return { state: "unknown", rawState: word };
  return { state: word as State, ...(word === "unknown" && input.rawState !== undefined && { rawState: input.rawState }) };
}

const marks = {
  written: { sign: "●", line: "solid" },
  deduced: { sign: "◇", line: "dashed" },
  unknown: { sign: "?", line: "dotted" },
  contested: { sign: "≠", line: "double" },
  replaced: { sign: "↺", line: "strike" },
} as const;

export function stateMark(state: State, config: StudioConfig, words: NavigatorWords) {
  const label = config.words?.[state];
  return { state, ...marks[state], label: label === undefined ? words.word(state) : words.text(label) };
}
export type StateMark = ReturnType<typeof stateMark>;
