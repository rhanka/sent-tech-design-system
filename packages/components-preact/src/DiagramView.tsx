import type { ComponentElement } from "./runtime.js";
import { createElement } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { DiagramViewHost, jsxStyle, type DiagramViewProps, type Shape } from "@sentropic/diagram-canvas/views/host";
import { Button } from "./Button.js";
import { Icon } from "./Icon.js";
import { IconButton } from "./IconButton.js";
import { Tooltip } from "./Tooltip.js";
export type { DiagramViewProps };

// Preact's runtime adapter normalizes the same JSX spellings on SVG nodes.
function node(shape: Shape, key: number): ComponentElement {
  const props: Record<string, unknown> = { key };
  for (const [name, value] of Object.entries(shape.attrs)) {
    if (value === undefined) continue;
    if (name === "style") {
      const css = String(value);
      props.style = jsxStyle(css);
      // JSX style objects cannot express priorities or repeated fallbacks.
      props.ref = (el: SVGElement | null) => { el?.setAttribute("style", css); };
    } else if (name === "tabindex") props.tabIndex = value;
    else if (name === "class") props.className = value;
    else if (/^(aria|data)-/.test(name)) props[name] = value;
    else props[name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
  }
  return createElement(shape.tag, props, shape.content ?? shape.children?.map(node));
}

const useCommit = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function DiagramView(props: DiagramViewProps) {
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<typeof import("./diagram-view/Tools.js").Tools | null>(null);
  const Tools = panel.current;
  const [, refresh] = useState(0);
  const [host] = useState(() => new DiagramViewHost(() => refresh(n => n + 1)));
  const frame = host.render(props);
  const edit = () => host.edit(stage.current!, async () => { panel.current = (await import("./diagram-view/Tools.js")).Tools; }, (callback, delay) => {
    const timer = setTimeout(callback, delay);
    return () => clearTimeout(timer);
  });
  useCommit(() => {
    const el = stage.current!;
    host.commit(frame, el, id =>
      el.querySelector<SVGElement>(`[data-card="${CSS.escape(id)}"] [data-toggle]`)?.focus());
  });
  useEffect(() => {
    const el = stage.current!;
    const observer = new ResizeObserver(() => host.resize(el));
    const wheel = (e: WheelEvent) => host.wheel(el, e);
    observer.observe(el);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
      observer.disconnect();
      host.dispose();
    };
  }, [host]);
  return (
    <figure className="st-diagramView" aria-label={frame.title}>
      <div className="st-diagramView-controls">
        {frame.chooser && <select aria-label={frame.chooser.label} value={frame.chooser.index}
          onChange={event => host.chooseDiagram(event.currentTarget.selectedIndex)}>
          {frame.chooser.names.map((name, i) => <option key={i} value={i}>{name}</option>)}
        </select>}
        {frame.edit ? <>
          <strong className="st-diagramView-title">{frame.title}</strong>
          <div className="st-diagramView-camera">
            {frame.edit.camera.map(c => <Tooltip key={c.action} content={c.label} placement="bottom">
              <IconButton variant="secondary" aria-label={c.label} onClick={() => host.command(stage.current!, c.action)}>
                <Icon name={c.icon} />
              </IconButton>
            </Tooltip>)}
          </div>
          <span className="st-diagramView-edit"><Button onClick={edit}>{frame.edit.label}</Button></span>
          {frame.panel && Tools && <Tools panel={frame.panel} />}
        </> : frame.controls.map(c => (
          <Button key={c.action} variant="secondary" size="sm" aria-label={c.label}
            onClick={() => host.command(stage.current!, c.action)}>{c.text}</Button>
        ))}
      </div>
      {frame.notes && <details><summary>{frame.notes.summary}</summary><p>{frame.notes.text}</p></details>}
      {frame.error && <p role="alert">{frame.error}</p>}
      <div className="st-diagramView-stage" ref={stage} role="region" tabIndex={0} aria-label={frame.title}
        data-editing={frame.panel ? "" : undefined} onScroll={() => host.scroll()}
        onClick={e => host.activate(e.currentTarget, e.target as Element, e)}
        onKeyDown={e => host.activate(e.currentTarget, e.target as Element, e, e.key)}
        onPointerDown={e => host.down(e.currentTarget, e)}
        onPointerMove={e => host.move(e.currentTarget, e)}
        onPointerUp={e => host.up(e)} onPointerCancel={e => host.cancel(e.pointerId)}
        onLostPointerCapture={e => host.lost(e.currentTarget, e.pointerId)}>
        {frame.plan && node(frame.plan.root, 0)}
        {frame.panel?.handles.map(h => (
          <button type="button" key={h.id} className="st-diagramView-handle" aria-label={h.name}
            title={h.name} data-handle={h.id} data-kind={h.kind} style={{ left: h.left, top: h.top,
              ["--st-link-handle-x" as string]: h.dx ? h.dx + "px" : undefined,
              ["--st-link-handle-y" as string]: h.dy ? h.dy + "px" : undefined }}>
            {h.kind === "handle" && <Icon name="move" />}
          </button>
        ))}
        {frame.panel && <div className="st-diagramView-reconnectNotice" role="alert"
          style={{ left: frame.panel.reconnectNotice?.left, top: frame.panel.reconnectNotice?.top }}>
          {frame.panel.reconnectNotice?.message}
        </div>}
      </div>
      {frame.plan?.legend?.typeKey ? <div className="st-diagramView-legend">
        {node(frame.plan.legend.root, 0)}
      </div> : frame.plan?.legend && <details className="st-diagramView-legend" open>
        <summary>{frame.plan.legend.title}</summary>
        {node(frame.plan.legend.root, 0)}
      </details>}
      {frame.notice && <p role="status">{frame.notice}</p>}
    </figure>
  );
}
