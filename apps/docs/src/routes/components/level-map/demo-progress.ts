export type Stars = 0 | 1 | 2 | 3;
export type Difficulty = "trail" | "summit";

export interface Progress {
  won: Partial<Record<number, Stars>>;
  unlocked: number[];
  inProgress: number | null;
  rememberedChapter: number;
}

export interface DemoSave {
  difficulty: Difficulty;
  progress: Record<Difficulty, Progress>;
}

export const LEVELS_PER_CHAPTER = 15;
export const levelNumbers = Array.from({ length: 19 }, (_, index) => index + 1);
export const chapterCount = Math.ceil(levelNumbers.length / LEVELS_PER_CHAPTER);

export function chapterOf(level: number) {
  return Math.ceil(level / LEVELS_PER_CHAPTER);
}

export function freshSave(): DemoSave {
  return {
    difficulty: "trail",
    progress: {
      trail: { won: { 1: 0, 2: 1, 3: 2, 5: 3 }, unlocked: [11], inProgress: null, rememberedChapter: 2 },
      summit: { won: { 1: 0, 2: 0, 5: 0 }, unlocked: [11], inProgress: null, rememberedChapter: 2 },
    },
  };
}

export function playableLevels(progress: Progress) {
  const unbeaten = levelNumbers.filter((level) => progress.won[level] === undefined);
  return new Set([
    ...levelNumbers.filter((level) => progress.won[level] !== undefined),
    ...unbeaten.slice(0, 3),
    ...progress.unlocked,
  ]);
}

export function openMap(progress: Progress) {
  const currentLevel = progress.inProgress ?? levelNumbers.find((level) => progress.won[level] === undefined);
  return {
    currentLevelId: currentLevel?.toString() ?? null,
    chapter: currentLevel === undefined ? progress.rememberedChapter : chapterOf(currentLevel),
  };
}

export function completeLevel(progress: Progress, level: number, stars: Stars): Progress {
  return {
    ...progress,
    inProgress: null,
    unlocked: [...playableLevels(progress)],
    won: { ...progress.won, [level]: Math.max(stars, progress.won[level] ?? 0) as Stars },
  };
}

const saveKey = "sentropic-docs-level-map-v1";

export function readSave(storage: Pick<Storage, "getItem"> | undefined): DemoSave {
  try {
    const stored = storage?.getItem(saveKey);
    if (stored) {
      const save = JSON.parse(stored) as DemoSave;
      if ((save.difficulty === "trail" || save.difficulty === "summit") && save.progress?.trail && save.progress.summit) {
        return save;
      }
    }
  } catch {
    // The example remains playable if storage is unavailable.
  }
  return freshSave();
}

export function writeSave(storage: Pick<Storage, "setItem">, save: DemoSave) {
  try {
    storage.setItem(saveKey, JSON.stringify(save));
  } catch {
    // The current demo keeps its state in memory.
  }
}
