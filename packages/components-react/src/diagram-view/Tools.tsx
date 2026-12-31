import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import "@sentropic/diagram-canvas/editor/controls.css";
import { Input } from "../Input.js";
import { Select } from "../Select.js";
import { Button } from "../Button.js";
import { IconButton } from "../IconButton.js";
import { Icon } from "../Icon.js";
import { Tooltip } from "../Tooltip.js";
import { Modal } from "../Modal.js";

function action(b: ToolPanel["save"]) {
  return <span key={b.expanded === undefined ? b.id : "disclosure"} data-action={b.id} data-variant={b.variant}>
    {b.icon
      ? <Tooltip content={b.label}>
          <IconButton variant={b.variant === "danger" ? "danger" : "secondary"} aria-label={b.label}
            aria-pressed={b.pressed} aria-expanded={b.expanded} disabled={b.disabled} onClick={b.run}>
            <Icon name={b.icon} />
          </IconButton>
        </Tooltip>
      : <Button variant={b.variant} size="sm" disabled={b.disabled} onClick={b.run}>{b.label}</Button>}
  </span>;
}

export function Tools({ panel }: { panel: ToolPanel }) {
  const dialog = panel.deletion;
  return (
    <section className="st-diagramView-panel" aria-label={panel.label} onKeyDown={panel.key}>
      {dialog && <Modal open title={dialog.title} preventDismiss footer={<>
        <span data-action="validate-delete"><Button variant="danger" disabled={dialog.disabled} onClick={dialog.apply}>{dialog.accept}</Button></span>
        <span data-action="cancel-delete" data-modal-initial-focus><Button variant="secondary" onClick={dialog.dismiss}>{dialog.cancel}</Button></span>
      </>}>
        {dialog.choices.length > 0 && <fieldset className="st-diagramView-deleteChoices" aria-label={dialog.title}>
          {dialog.choices.map(choice => <label key={choice.value}>
            <input type="radio" name={dialog.group} checked={dialog.value === choice.value} onChange={() => dialog.pick(choice.value)} />
            {choice.label}
          </label>)}
        </fieldset>}
        {dialog.warnings.length > 0 && <div role="note" aria-live="polite">
          {dialog.warnings.map(warning => <p key={warning}>{warning}</p>)}
        </div>}
      </Modal>}
      {action(panel.save)}
      <div className="st-diagramView-tools">
        <div>{panel.modes.map(action)}</div>
        <div>{panel.history.map(action)}</div>
      </div>
      <div className="st-diagramView-inspector" data-folded={!panel.disclosure.expanded}>
        <div className="st-diagramView-status">
          <span role="status">{panel.status}</span>
          {!panel.confirm && action(panel.disclosure)}
        </div>
        {panel.refusal && <div className="st-diagramTools__refusal" role="alert">{panel.refusal}</div>}
        <div className="st-diagramView-fields" data-empty={panel.empty}>
          {panel.fields.map(f => <div key={f.id} data-field={f.id}>
            {f.options
              ? <Select label={f.label} value={f.value} options={f.options} onChange={e => f.set(e.currentTarget.value)} />
              : <Input label={f.label} value={f.value} onInput={e => f.set(e.currentTarget.value)} />}
            {f.action && action(f.action)}
          </div>)}
          {panel.hint && <div className="st-diagramView-hint">{panel.hint}</div>}
          {panel.actions.length > 0 && <div className="st-diagramView-actions">{panel.actions.map(action)}</div>}
        </div>
      </div>
    </section>
  );
}
