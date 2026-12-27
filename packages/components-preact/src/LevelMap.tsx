import { Check, Lock } from "lucide-preact";
import { useId, useLayoutEffect, useRef } from "preact/hooks";
import { Button } from "./Button.js";
import { Grid } from "./Grid.js";
import { Icon } from "./Icon.js";
import { PaginationNav } from "./PaginationNav.js";
import { Rating } from "./Rating.js";
import { Tile } from "./Tile.js";
import type { ComponentChildren, TargetedKeyboardEvent } from "./runtime.js";

export interface LevelMapChapter {
  number: number;
  title: string;
  summaryLabel: string;
}

export interface LevelMapLevel {
  id: string;
  number: number;
  status: "passed" | "open" | "locked";
  accessibleName: string;
  /** Required in star mode. Open and locked levels carry zero stars. */
  stars?: 0 | 1 | 2 | 3;
}

export interface LevelMapReward {
  id: string;
  earned: boolean;
  accessibleName: string;
  /** Noninteractive, decorative artwork. */
  artwork: ComponentChildren;
}

export interface LevelMapLabels {
  navigation: string;
  previous: string;
  next: string;
  /** Supply alongside onBack. Keep the visible label within 15 characters. */
  back?: string;
}

export interface LevelMapProps {
  chapter: LevelMapChapter;
  chapterCount: number | null;
  scoring: "stars" | "tiered";
  levels: readonly LevelMapLevel[];
  currentLevelId: string | null;
  rewards: readonly LevelMapReward[];
  labels: LevelMapLabels;
  onLevelActivate: (id: string) => void;
  onChapterChange: (chapter: number) => void;
  onBack?: () => void;
  /** Override keyboard-opener detection when the host replaces or manages the opener. */
  autoFocus?: boolean;
}

function revealFocus(map: HTMLElement, target: EventTarget | null) {
  if (!(target instanceof HTMLElement) || !target.matches(".st-levelMap__tile, h2")) return;
  const dock = map.querySelector(".st-levelMap__dock");
  if (!dock) return;
  // The dock can wrap as text grows. Use its actual height when bringing a tile into view.
  map.style.setProperty("--st-levelMap-dock-space", `${Math.ceil(dock.getBoundingClientRect().height) + 4}px`);
  target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

function moveTileFocus(event: TargetedKeyboardEvent<HTMLElement>, index: number) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
  const list = event.currentTarget.closest("ol");
  if (!list) return;
  const buttons = Array.from(list.querySelectorAll("button"));
  const style = getComputedStyle(list);
  const columns = Number(style.getPropertyValue("--st-levelMap-columns")) || 5;
  const rowStart = index - index % columns;
  const direction = style.direction === "rtl" ? -1 : 1;

  let next: HTMLButtonElement | undefined;
  switch (event.key) {
    case "Home":
      next = buttons.find((button) => !button.disabled);
      break;
    case "End":
      next = buttons.reverse().find((button) => !button.disabled);
      break;
    case "ArrowLeft":
    case "ArrowRight": {
      const step = event.key === "ArrowRight" ? direction : -direction;
      for (let target = index + step; target >= rowStart && target < rowStart + columns; target += step) {
        const button = buttons[target];
        if (button && !button.disabled) {
          next = button;
          break;
        }
      }
      break;
    }
    case "ArrowUp":
    case "ArrowDown": {
      const step = event.key === "ArrowDown" ? columns : -columns;
      for (let target = index + step; target >= 0 && target < buttons.length; target += step) {
        if (!buttons[target].disabled) {
          next = buttons[target];
          break;
        }
      }
      break;
    }
    default:
      return;
  }
  event.preventDefault();
  next?.focus();
}

export function LevelMap({
  chapter,
  chapterCount,
  scoring,
  levels,
  currentLevelId,
  rewards,
  labels,
  onLevelActivate,
  onChapterChange,
  onBack,
  autoFocus,
}: LevelMapProps) {
  const id = useId();
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const displayedChapter = useRef<number | undefined>(undefined);
  const requestedChapter = useRef<number | undefined>(undefined);
  const stars = scoring === "stars";
  const score = levels.reduce((total, level) => (
    level.status === "passed" ? total + (stars ? level.stars ?? 0 : 1) : total
  ), 0);
  const back = labels.back ? onBack : undefined;

  useLayoutEffect(() => {
    const previous = displayedChapter.current;
    displayedChapter.current = chapter.number;
    if (previous === undefined) {
      const current = section.current?.querySelector<HTMLButtonElement>('button[aria-current="step"]');
      const opener = section.current?.ownerDocument.activeElement;
      if (autoFocus ?? opener?.matches(":focus-visible")) (current ?? heading.current)?.focus();
      current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    } else if (previous !== chapter.number) {
      if (requestedChapter.current === chapter.number) heading.current?.focus();
      requestedChapter.current = undefined;
    }
  }, [chapter.number, autoFocus]);

  return (
    <section
      className="st-levelMap"
      ref={section}
      aria-labelledby={`${id}-heading`}
      onFocusCapture={(event) => revealFocus(event.currentTarget, event.target)}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented && back) {
          event.preventDefault();
          event.stopPropagation();
          back();
        }
      }}
    >
      <div className="st-levelMap__layout">
        <header className="st-levelMap__header">
          <h2 id={`${id}-heading`} ref={heading} tabIndex={-1} aria-describedby={`${id}-summary`}>
            {chapter.title}
          </h2>
          <p id={`${id}-summary`} aria-hidden="true">{chapter.summaryLabel} {score} / {levels.length * (stars ? 3 : 1)}</p>
        </header>
        <div className="st-levelMap__board">
          <Grid as="ol" className="st-levelMap__levels" role="list">
            {levels.map((level, index) => {
              const locked = level.status === "locked";
              const current = !locked && level.id === currentLevelId;
              const showCheck = level.status === "passed" && (!stars || level.stars === 0);
              return (
                <li key={level.id} value={level.number}>
                  <Tile
                    className="st-levelMap__tile"
                    variant="clickable"
                    disabled={locked}
                    aria-current={current ? "step" : undefined}
                    aria-label={level.accessibleName}
                    onClick={locked ? undefined : () => onLevelActivate(level.id)}
                    onKeyDown={(event) => moveTileFocus(event, index)}
                  >
                    <span className="st-levelMap__number" aria-hidden="true">
                      {level.number}
                      {showCheck && <Icon glyph={Check} size={12} className="st-levelMap__check" />}
                    </span>
                    {locked && <Icon glyph={Lock} size={14} />}
                    {stars && !locked && <Rating max={3} value={level.stars ?? 0} readonly compact aria-hidden="true" />}
                  </Tile>
                </li>
              );
            })}
          </Grid>
          {levels.length >= 3 && rewards.length > 0 && (
            <ul className="st-levelMap__rewards" role="list">
              {rewards.slice(0, Math.floor(levels.length / 3)).map((reward) => (
                <li key={reward.id}>
                  <span className="st-levelMap__reward" data-earned={reward.earned ? "true" : undefined} role="img" aria-label={reward.accessibleName}>
                    <span className="st-levelMap__artwork" aria-hidden="true">{reward.artwork}</span>
                    {reward.earned && <Icon glyph={Check} className="st-levelMap__check" size={14} />}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="st-levelMap__dock">
          <PaginationNav
            mode="adjacent"
            page={chapter.number}
            pageCount={chapterCount ?? undefined}
            label={labels.navigation}
            previousLabel={labels.previous}
            nextLabel={labels.next}
            onPageChange={(target) => {
              requestedChapter.current = target;
              onChapterChange(target);
            }}
          />
          {back && <Button variant="secondary" onClick={back}>{labels.back}</Button>}
        </div>
      </div>
    </section>
  );
}
