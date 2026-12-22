import {
  headerToggleOffsets,
  lineBoxHeight,
  type DiagramCardToggle,
  type DiagramGlyphPaths,
  type LaidOutLine,
} from "@sentropic/diagram-canvas/diagramCardModel";
import { getDiagramGlyph } from "@sentropic/diagram-canvas/diagram-icons";
import { css } from "./css.js";
import { DiagramFoldToggle } from "./DiagramFoldToggle.js";
// Side effect: SVG presentation attributes are written in kebab case on Preact core.
import "../runtime.js";

export interface DiagramCardHeaderProps {
  kicker: readonly LaidOutLine[];
  title: readonly LaidOutLine[];
  iconName?: string | undefined;
  iconGlyph?: DiagramGlyphPaths | undefined;
  /** Pictogram box edge; defaults to the v1 `70` (v2: `52`). */
  iconSize?: number | undefined;
  /** Frame header inset when rendered inside a zone header (`16` in v1, `12` in v2). */
  headerInset?: number | undefined;
  headerRightInset?: number | undefined;
  headerTextWidth: number;
  /** Header row height computed by the shared card model. */
  headerBlockHeight: number;
  toggle?: DiagramCardToggle | undefined;
  /** Extra px the toggle slot is pulled up inside a zone header. */
  toggleTopOffset?: number | undefined;
}

/** Inline style of one laid-out line. `baseSize` is the size the stylesheet already sets. */
export function lineStyle(line: LaidOutLine, baseSize?: number) {
  const box = lineBoxHeight(line.size);
  return css(`${baseSize === undefined || line.size === baseSize ? "" : `font-size:${line.size}px;`}line-height:${box}px;height:${box}px`);
}

/** Header row shared by the card and the zone: icon box, kicker over title, toggle slot. */
export function DiagramCardHeader({
  kicker, title, iconName, iconGlyph, iconSize = 70, headerInset, headerRightInset,
  headerTextWidth, headerBlockHeight, toggle, toggleTopOffset,
}: DiagramCardHeaderProps) {
  const named = iconName !== undefined && iconName !== "none";
  const glyph = iconGlyph ?? (named ? getDiagramGlyph(iconName) ?? getDiagramGlyph("unknown") : undefined);
  // ArchiMate standard mark (owner Q6), as in the Svelte header: only the
  // standard silhouette in the icon slot, never the decorative duotone
  // diamond. The grouping frame uses the card text ink.
  const isArchimateMark = iconName !== undefined && iconName.startsWith("archimate-");
  const archimateInk = iconName === "archimate-grouping"
    ? "var(--st-component-diagramCard-text, var(--st-semantic-text-primary))"
    : "var(--st-component-diagramIcon-faceStroke, var(--st-semantic-feedback-info))";
  return (
    <div className="st-diagramCardHeader" style={css(`height:${headerBlockHeight}px`)}>
      {named && glyph !== undefined ? (
        <svg className="st-diagramCardHeader-icon" data-diagram-icon={iconName} viewBox="0 0 64 64" width={iconSize} height={iconSize} aria-hidden="true" focusable="false">
          {isArchimateMark ? null : (
            <path d="M8 53L32 44L56 53L32 62Z" fill="var(--st-component-diagramIcon-baseFill, color-mix(in srgb, var(--st-semantic-feedback-info) 18%, var(--st-semantic-surface-raised)))" />
          )}
          <path d={glyph.face} fill={isArchimateMark ? "var(--st-semantic-surface-raised)" : "var(--st-component-diagramIcon-faceFill, color-mix(in srgb, var(--st-semantic-feedback-info) 75%, var(--st-semantic-surface-raised)))"} stroke={isArchimateMark ? archimateInk : "var(--st-component-diagramIcon-faceStroke, var(--st-semantic-feedback-info))"} strokeWidth={isArchimateMark ? "2" : "1.5"} strokeLinejoin="round" />
          {glyph.line === undefined ? null : (
            <path
              d={glyph.line}
              fill="none"
              stroke={glyph.darkLine === true
                ? "var(--st-component-diagramIcon-lineDarkStroke, var(--st-semantic-feedback-info))"
                : "var(--st-component-diagramIcon-lineStroke, var(--st-semantic-surface-raised))"}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {glyph.text === undefined ? null : (
            <text x="32" y="47" textAnchor="middle" fill="var(--st-component-diagramIcon-lineStroke, var(--st-semantic-surface-raised))" fontSize="13" fontWeight="750">{glyph.text}</text>
          )}
        </svg>
      ) : null}
      <div className="st-diagramCardHeader-text" style={css(`width:${headerTextWidth}px`)}>
        {kicker.map((line, index) => <span key={`kicker-${index}`} className="st-diagramCard-kicker" style={lineStyle(line, 22)}>{line.text}</span>)}
        {title.map((line, index) => <span key={`title-${index}`} className="st-diagramCard-title" style={lineStyle(line, 32)}>{line.text}</span>)}
      </div>
      {toggle === undefined ? null : (
        <div className="st-diagramCard-toggle" style={headerToggleOffsets(toggleTopOffset, headerInset, headerRightInset)}>
          <DiagramFoldToggle {...toggle} />
        </div>
      )}
    </div>
  );
}
