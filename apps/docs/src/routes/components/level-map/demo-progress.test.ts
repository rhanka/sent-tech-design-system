import { describe, expect, it } from "vitest";
import { completeLevel, freshSave, levelNumbers, openMap, playableLevels, readSave, writeSave } from "./demo-progress";

describe("the synthetic LevelMap host", () => {
  it("unlocks the first three unbeaten levels after sparse wins and preserves earlier unlocks", () => {
    const game = freshSave().progress.trail;
    expect([...playableLevels(game)]).toEqual([1, 2, 3, 5, 4, 6, 7, 11]);
    const updated = completeLevel(game, 7, 2);
    expect(playableLevels(updated)).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 11]));
    expect(updated.won[1]).toBe(0);
  });

  it("restores saved difficulty, then prioritizes a board in progress over the remembered chapter", () => {
    const game = freshSave();
    game.difficulty = "summit";
    game.progress.summit.inProgress = 2;
    const entries = new Map<string, string>();
    writeSave({ setItem: (key, value) => entries.set(key, value) }, game);
    const saved = readSave({ getItem: (key) => entries.get(key) ?? null });
    expect(saved.difficulty).toBe("summit");
    expect(openMap(saved.progress[saved.difficulty])).toEqual({ currentLevelId: "2", chapter: 1 });
  });

  it("opens the first unbeaten level or returns to the remembered chapter after clearing the game", () => {
    const game = freshSave().progress.trail;
    expect(openMap(game)).toEqual({ currentLevelId: "4", chapter: 1 });
    const cleared = { ...game, won: Object.fromEntries(levelNumbers.map((level) => [level, 0 as const])) };
    expect(openMap(cleared)).toEqual({ currentLevelId: null, chapter: 2 });
    expect([...playableLevels(cleared)]).toEqual(levelNumbers);
  });
});
