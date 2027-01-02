import { foldToggleHoverStyle, foldToggleStyle, type FoldToggleProps } from "@sentropic/diagram-canvas/diagramCardModel";
import { Minus, Plus } from "lucide-preact";
import { IconButton } from "../IconButton.js";
import { css } from "./css.js";

/** The +/− control of a container. Internal: the card, zone and ArchiMate hosts place it. */
export function DiagramFoldToggle({ label, collapsed, onToggle, profile, headerHeight, side }: FoldToggleProps) {
  const Glyph = collapsed ? Plus : Minus;
  return (
    <IconButton
      size="sm"
      variant="ghost"
      className={profile && `st-diagram${profile}-toggle`}
      style={css(profile ? `${foldToggleStyle(headerHeight, side)};${foldToggleHoverStyle}` : foldToggleHoverStyle)}
      aria-label={label}
      aria-expanded={!collapsed}
      onClick={() => onToggle?.()}
    >
      <Glyph size="var(--st-component-button-anatomy-density-sm-fontSize)" aria-hidden="true" />
    </IconButton>
  );
}
