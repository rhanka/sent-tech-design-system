import { render } from "preact";
import { viewNotations } from "@sentropic/diagram-canvas/views";
import { useMemo, useState } from "preact/hooks";
import { DiagramView } from "../../packages/components-preact/src/DiagramView.tsx";
import { ContentSwitcher } from "../../packages/components-preact/src/ContentSwitcher.tsx";
import { Icon } from "../../packages/components-preact/src/Icon.tsx";
import { IconButton } from "../../packages/components-preact/src/IconButton.tsx";
import { Select } from "../../packages/components-preact/src/Select.tsx";
import { libraryDemo } from "../../apps/docs/src/routes/components/diagram-view/editing.ts";
import { views } from "./gallery-data.js";

const modes = ["Simple", "Atlas", "ArchiMate", "BPMN"].map(label => ({ id: label.toLowerCase(), label }));
const layouts = views.map(({ layout, label }, i) => ({ value: layout, label: String(i + 1).padStart(2, "0") + "  ·  " + label }));
const examples = { atlas: libraryDemo(false, true), archimate: libraryDemo(true, true) };

function Gallery() {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState("simple");
  const [theme, setTheme] = useState("light");
  const { title, scene, layout } = views[index];
  const file = layout === "file";
  const choices = viewNotations(layout);
  const notation = choices.includes(mode) ? mode : choices[0];
  const edit = layout === "architecture" && examples[notation];
  // Reuse the source and journal when changing the page theme mid-edit.
  const props = useMemo(() => edit ? edit() : { scene, locale: "fr", layout, title, prefix: "lecture-", notation }, [index, notation]);
  const change = fn => value => {
    if (!document.querySelector("[data-editing]") || confirm("Quitter l’éditeur et perdre les modifications non enregistrées ?")) fn(value);
  };
  function move(step) { change(setIndex)((index + step + views.length) % views.length); }
  return <>
    <header>
      <h1><Icon name="layers" /> Galerie de diagrammes</h1>
      <ContentSwitcher size="sm" aria-label="Thème" value={theme} items={[{ id: "light", label: "Clair" }, { id: "dark", label: "Sombre" }]}
        onChange={value => { document.documentElement.dataset.colorMode = value; setTheme(value); }} />
    </header>
    <main data-layout={layout}>
      <nav aria-label="Parcourir les vues">
        <div className="layout-picker">
          <Select aria-label="Disposition" value={layout} options={layouts}
            onChange={e => { change(setIndex)(e.currentTarget.selectedIndex); e.currentTarget.value = layout; }} />
          <IconButton variant="secondary" aria-label="Vue précédente" onClick={() => move(-1)}><Icon name="arrow-left" /></IconButton>
          <IconButton variant="secondary" aria-label="Vue suivante" onClick={() => move(1)}><Icon name="arrow-right" /></IconButton>
        </div>
        <ContentSwitcher aria-label="Notation" value={notation} items={modes.filter(item => choices.includes(item.id))}
          onChange={change(setMode)} />
      </nav>
      <div className="story">
        <p>Bibliothèque du quartier <span>·</span> Exemple fictif</p>
        <h2 aria-live="polite">{title}</h2>
      </div>
      <DiagramView key={layout + notation} {...props} />
      <footer>
        <p><a href="tailles.html">Comparer la taille des cartes avant et après</a></p>
        <p>{file ? "Le plan reprend les positions du fichier BPMN. « Ranger » propose une autre disposition."
          : "BPMN est proposé pour les étapes et le plan du fichier. Utilisez « 100 % » pour lire les détails."}</p>
        <p><strong>Édition limitée.</strong> « Modifier » fonctionne sur l’architecture Atlas et ArchiMate.
          {" "}Les autres vues, Simple et BPMN restent en lecture seule. Il n’existe pas encore d’éditeur BPMN.
          {" "}Les changements enregistrés dans cette galerie disparaissent à la fermeture ou au rechargement de la page.</p>
      </footer>
    </main>
  </>;
}
render(<Gallery />, document.body);
