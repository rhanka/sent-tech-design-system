import { useId, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { createStudioView, renderInlineMarkdown } from "@sentropic/graph/studio";
import type { StudioView, StudioProps } from "@sentropic/graph/studio";
import { shapeSvgPath } from "@sentropic/graph";
import { attachPart } from "@sentropic/graph/studio/canvas";
import "@sentropic/graph/studio.css";
import { AppChrome } from "../AppChrome.js";
import { AppShell } from "../AppShell.js";
import { Button } from "../Button.js";
import { Checkbox } from "../Checkbox.js";
import { Drawer } from "../Drawer.js";
import { Search } from "../Search.js";
import { Select } from "../Select.js";
import { Slider } from "../Slider.js";
import { useValue, type MaybeSignal } from "../signals.js";
import type { ComponentChildren } from "../runtime.js";

type Props = Omit<StudioProps, "dataset" | "state"> & {
  dataset: MaybeSignal<StudioProps["dataset"]>;
  state?: MaybeSignal<StudioProps["state"]>;
};

// Type glyph paint: hollow/box swatches are outline-only (no fill);
// a bold border doubles the outline stroke width.
function glyph(w: any) {
  const hollow = !!w.isBox || w.variant?.fill === "hollow" || w.variant?.fill === "none";
  const bold = w.variant?.border === "bold";
  const paint = w.color || "currentColor";
  return {
    fill: hollow ? "none" : paint,
    stroke: hollow || bold ? paint : "none",
    width: bold ? 2.8 : 1.4,
  };
}

function Host({ view, kind, props }: { view: StudioView; kind: string; props: StudioProps }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => attachPart(ref.current, kind, view, props), [view, kind]);
  return kind === "canvas"
    ? <div ref={ref} className="st-studio__host" role="group" tabIndex={0} aria-label={view.snapshot.graphLabel} />
    : <div ref={ref} className={"st-studio__" + kind} role="region" aria-label="Citations" />;
}

export function component(part: string) {
  function Studio(input: Props) {
    const dataset = useValue(input.dataset);
    const state = useValue(input.state);
    const props = { ...input, state, dataset };
    const id = useId();
    // One view per dataset id (like the Svelte {#key dataset.id}): a replaced
    // dataset object (window → full, next revision) updates the controller in
    // place below, keeping selection, grouping and the canvas camera.
    const view = useMemo(() => createStudioView(props, part), [dataset.id]);
    const [, refresh] = useState(0);
    // Scroll-once key for the current citation passage, scoped to this
    // one mounted studio instance (never shared across instances).
    const scrolledCiteRef = useRef<string | null>(null);
    useLayoutEffect(() => {
      const remove = view.subscribe(() => refresh(n => n + 1));
      return () => { remove(); view.destroy(); };
    }, [view]);
    useLayoutEffect(() => {
      view.controller.update(props);
    }, [view, dataset, state, input.locale, input.labels, input.onIntent, input.review, input.review?.authorized, input.download, input.onInspectFinding, input.patch, input.patch?.authorized, input.details, input.indexSize, input.queueStatus, input.load, input.models, input.renderCitations, input.renderSource]);
    const page = view.snapshot;
    // Scroll the passage opened in the source viewer into view, once per
    // citeKey (owner-scoped id); closing the viewer forgets the key so
    // reopening the same passage scrolls again.
    // Viewer closed: forget the scrolled passage so reopening it scrolls
    // again (refs now attach only to the current passage, see draw()).
    useLayoutEffect(() => {
      if (!view.snapshot.model.state.source) scrolledCiteRef.current = null;
    });
    const maybeScroll = (el: HTMLElement | null, w: any) => {
      if (!el) return;
      if (!w?.current || !el.isConnected || typeof el.scrollIntoView !== "function") {
        if (!view.snapshot.model.state.source) scrolledCiteRef.current = null;
        return;
      }
      const key = w.citeKey ?? `${w.owner ?? ""}#${w.citeId ?? ""}`;
      if (scrolledCiteRef.current === key) return;
      scrolledCiteRef.current = key;
      const raf = typeof requestAnimationFrame === "function"
        ? requestAnimationFrame : (fn: () => void) => setTimeout(fn, 0);
      raf(() => { if (el.isConnected) el.scrollIntoView({ block: "nearest" }); });
    };
    function draw(w: any, i = 0): ComponentChildren {
      if (!w) return null;
      const key = w.kind + i;
      switch (w.kind) {
        case "button":
          return <Button key={key} size="sm" variant={w.pressed ? "primary" : "ghost"} onClick={w.run} disabled={w.disabled}
            title={w.title} aria-label={w.title} aria-pressed={w.pressed}>
            {(w.shape || w.color) && <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true">
              <path d={shapeSvgPath(w.shape || "dot", 5)} fill={glyph(w).fill} stroke={glyph(w).stroke} strokeWidth={glyph(w).width} />
            </svg>}
            {w.label}
          </Button>;
        case "section":
          return <section key={key} className="st-studio__section">
            <Button size="sm" variant="secondary" aria-expanded={w.expanded} onClick={w.run}>
              {w.label}<span aria-hidden="true">{w.expanded ? "−" : "+"}</span>
            </Button>
            {w.expanded && <div className="st-studio__stack">{w.children.map(draw)}</div>}
          </section>;
        case "checkbox":
          return <Checkbox key={key} label={w.label} checked={w.checked} disabled={w.disabled}
            onChange={event => w.run(event.currentTarget.checked)} />;
        case "table":
          return <div key={key} className="st-studio__table-scroll" role="region" aria-label={w.label} tabIndex={0}>
            <table className="st-studio__table">
              <caption>{w.label}</caption>
              <thead><tr>{w.headers.map((header: string, j: number) => <th key={j} scope="col">{header}</th>)}</tr></thead>
              <tbody>{w.rows.map((cells: any[], j: number) => <tr key={j}>
                {cells.map((cell, k) => <td key={k}>{cell?.kind ? draw(cell) : cell}</td>)}
              </tr>)}</tbody>
            </table>
          </div>;
        case "search":
          return <Search key={key} size="sm" fluid placeholder={w.label} aria-label={w.label} value={w.value}
            onInput={event => w.run(event.currentTarget.value)} onClear={() => w.run("")}
            onKeyDown={event => { if (event.key === "Enter") w.submit?.(); }} />;
        case "slider":
          // Native change (drag end) bubbles from the slider input to the
          // enclosing element: commit once, after live input updates.
          return w.commit
            ? <div key={key} onChange={event => w.commit(Number((event.target as HTMLInputElement).value))}>
                <Slider size="sm" label={w.label} value={w.value} min={w.min} max={w.max}
                  step={w.step} disabled={w.disabled} onChange={w.run} />
              </div>
            : <Slider key={key} size="sm" label={w.label} value={w.value} min={w.min} max={w.max}
                step={w.step} disabled={w.disabled} onChange={w.run} />;
        case "canvas":
        case "source":
          return <Host key={w.kind === "source" ? page.model.state.source.id : key} view={view} kind={w.kind} props={props} />;
        case "citations":
          if (props.renderCitations) return <Host key={page.model.state.focusId} view={view} kind={w.kind} props={props} />;
          break;
        case "properties":
          return <dl key={key} className="st-studio__properties">
            {w.rows?.map((row: any, j: number) => <div key={j}>
              <dt>{row.label}</dt><dd style={{ whiteSpace: "pre-line" }}>{row.value}</dd>
            </div>)}
          </dl>;
        case "heading":
          return <h3 key={key} className="st-studio__heading">{w.label}</h3>;
        case "markdown":
          return <div key={key} className="st-studio__markdown"
            dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(w.label) }} />;
      }
      return <div key={key} ref={w.current ? (el: HTMLElement | null) => maybeScroll(el, w) : undefined}
        className={"st-studio__" + w.kind} role={w.kind === "status" ? "status" : undefined}
        data-cite-key={w.citeKey} data-cite-current={w.current ? "true" : undefined}
        aria-current={w.current ? "true" : undefined}
        style={{ paddingInlineStart: w.indent ? w.indent + "rem" : undefined }}>
        {w.label ?? ""}{w.children?.map(draw)}
      </div>;
    }
    const t = (en: string, fr = en) =>
      input.labels?.[en] ?? (input.locale === "fr" ? fr : en);
    const isLoading = input.load === "loading";
    const hasLoadError = typeof input.load === "object" && input.load !== null && "error" in input.load;
    const loadError = hasLoadError ? (input.load as { error: string }).error : "";
    const showLoadState = isLoading || hasLoadError;
    const formatModelOption = (item: { id: string; label: string; nodeCount?: number }) => {
      if (item.nodeCount == null) return item.label;
      const unit = item.nodeCount === 1 ? t("node", "nœud") : t("nodes", "nœuds");
      return `${item.label} — ${item.nodeCount} ${unit}`;
    };
    const modelSelect = input.models && input.models.items.length > 1
      ? <div className="st-studio__model">
          <Select size="sm" className="st-studio__model-select" label={t("Model", "Modèle")}
            aria-label={t("Model", "Modèle")} value={dataset.modelId ?? ""}
            disabled={input.models.pending}
            onChange={(event: any) => input.models?.select(event.currentTarget.value)}>
            {input.models.items.map((item) => <option key={item.id} value={item.id}>{formatModelOption(item)}</option>)}
          </Select>
        </div>
      : null;
    const loadState = isLoading
      ? <section className="st-studio__state st-studio__state--loading" role="status" aria-live="polite">
          <p className="st-studio__state-kicker">{t("Loading", "Chargement")}</p>
          <h2 className="st-studio__state-title">{t("Fetching knowledge graph…", "Chargement du graphe de connaissances…")}</h2>
        </section>
      : <section className="st-studio__state st-studio__state--error" role="alert">
          <p className="st-studio__state-kicker">{t("Error", "Erreur")}</p>
          <h2 className="st-studio__state-title">{t("Could not load graph", "Impossible de charger le graphe")}</h2>
          {loadError && <p className="st-studio__state-detail">{loadError}</p>}
        </section>;
    const isEmptyWorkspace = !showLoadState
      && page.model.state.activeView === "workspace"
      && (((page.model as any).graphView?.scene?.nodes?.length ?? 0) === 0);
    const studioOptions = (page.model.state as any)?.options;
    const hasActiveFilters = Boolean(
      studioOptions?.visibility?.hidden?.length ||
        studioOptions?.visibility?.solo?.length ||
        studioOptions?.groupBy?.grouped?.length ||
        studioOptions?.timeCursor != null ||
        studioOptions?.showWeakLinks === false,
    );
    const resetFilters = () => {
      const opts = studioOptions;
      if (opts.visibility.hidden.length || opts.visibility.solo.length || opts.groupBy.grouped.length) {
        page.model.dispatch({ type: "reset" } as any);
      }
      if (opts.timeCursor != null) page.model.dispatch({ type: "time", value: null } as any);
      if (!opts.showWeakLinks) page.model.dispatch({ type: "weak" } as any);
    };
    const main = <div className="st-studio__main">
      <div inert={!!page.model.state.source}>{draw(page.main)}</div>
      {isEmptyWorkspace && <div className="st-studio__empty" role="status" aria-live="polite" inert={!!page.model.state.source}>
        <p className="st-studio__empty-title">{t("No nodes to display", "Aucun nœud à afficher")}</p>
        <p className="st-studio__muted">{t("Adjust the filters or load a graph.", "Ajustez les filtres ou chargez un graphe.")}</p>
        {hasActiveFilters && <Button size="sm" variant="secondary" onClick={resetFilters}>
          {t("Reset filters", "Réinitialiser les filtres")}
        </Button>}
      </div>}
      {page.model.state.source && draw({ kind: "source" })}
    </div>;
    const topChrome = <><AppChrome brandName={page.title} productName={dataset.label} extraSelectors={modelSelect} />{draw(page.header)}</>;
    const workspace = input.embedded ? <div className="st-studio__embed">
      <div className="st-studio__top"><strong>{dataset.label}</strong>{modelSelect}{draw(page.header)}</div>
      {showLoadState ? loadState : <div className="st-studio__panes">
        <aside aria-label={page.leftLabel} className="st-studio__pane">{draw(page.left)}</aside>
        {main}
        <aside aria-label={page.rightLabel} className="st-studio__pane">{draw(page.right)}</aside>
      </div>}
    </div> : showLoadState ? <div className="st-studio__full">
        <div className="st-studio__topChrome">{topChrome}</div>
        {loadState}
      </div>
      : <AppShell variant="workspace" mainId={id} navigationLabel={page.leftLabel} contextLabel={page.rightLabel}
      topChrome={topChrome}
      navigationPanel={draw(page.left)} main={main} contextPanel={draw(page.right)} />;
    return <div className="st-studio" data-view={page.model.state.activeView}>
      {part === "OntologyStudio" ? workspace : draw(page.part)}
      {!showLoadState && page.drawer && <Drawer open placement={page.drawer} title={page.drawer === "left" ? page.leftLabel : page.rightLabel}
        onClose={page.close}>{draw(page[page.drawer])}</Drawer>}
    </div>;
  }
  Studio.displayName = part;
  return Studio;
}
