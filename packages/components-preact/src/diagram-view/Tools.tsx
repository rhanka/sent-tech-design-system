import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import "@sentropic/diagram-canvas/editor/controls.css";
import { Input } from "../Input.js";
import { Select } from "../Select.js";
import { Button } from "../Button.js";

export function Tools({ panel }: { panel: ToolPanel }) {
  const buttons = (items: ToolPanel["actions"]) => items.map(b =>
    <span key={b.id} data-action={b.id}><Button variant={b.variant} disabled={b.disabled} onClick={b.run}>{b.label}</Button></span>);
  return (
    <section className="st-diagramView-panel" aria-label={panel.label} onKeyDown={panel.key}>
      <div className="st-diagramView-tools">{buttons(panel.toolbar)}<span role="status">{panel.status}</span></div>
      {panel.refusal && <div role="alert">{panel.refusal}</div>}
      <div className="st-diagramView-fields">
        {panel.fields.map(f => <div key={f.id} data-field={f.id}>
          {f.options
            ? <Select label={f.label} value={f.value} options={f.options} onChange={e => f.set(e.currentTarget.value)} />
            : <Input label={f.label} value={f.value} onInput={e => f.set(e.currentTarget.value)} />}
        </div>)}
      </div>
      {panel.hint && <div>{panel.hint}</div>}
      {panel.actions.length > 0 && <div className="st-diagramView-tools">{buttons(panel.actions)}</div>}
    </section>
  );
}
