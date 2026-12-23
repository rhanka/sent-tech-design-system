import type { LaidOutLine } from "@sentropic/diagram-canvas/diagramCardModel";
import { css } from "./css.js";
import { DiagramCardHeader, lineStyle, type DiagramCardHeaderProps } from "./DiagramCardHeader.js";

interface DiagramZoneHeaderProps extends Omit<DiagramCardHeaderProps, "toggleTopOffset"> {
  subtitle: readonly LaidOutLine[];
  subtitleWidth: number;
  description?: readonly LaidOutLine[] | undefined;
  descriptionWidth?: number | undefined;
  /** Frame-top inset of the toggle, while the header band starts at `headerInset`. */
  toggleTopInset?: number | undefined;
}

/** The shared header row, then the subtitle and description blocks under the icon. */
export function DiagramZoneHeader({
  subtitle, subtitleWidth, description = [], descriptionWidth, toggleTopInset, headerInset = 16, ...header
}: DiagramZoneHeaderProps) {
  return (
    <div className="st-diagramZoneHeader">
      <DiagramCardHeader {...header} headerInset={headerInset} toggleTopOffset={toggleTopInset === undefined ? undefined : toggleTopInset - headerInset} />
      {subtitle.length === 0 ? null : (
        <div className="st-diagramZoneHeader-subtitle" style={css(`width:${subtitleWidth}px`)}>
          {subtitle.map((line, index) => <span key={index} className="st-diagramZone-subtitle" style={lineStyle(line)}>{line.text}</span>)}
        </div>
      )}
      {description.length === 0 ? null : (
        <div className="st-diagramZoneHeader-description" style={css(`width:${descriptionWidth}px`)}>
          {description.map((line, index) => <span key={index} className="st-diagramZone-description" style={lineStyle(line)}>{line.text}</span>)}
        </div>
      )}
    </div>
  );
}
