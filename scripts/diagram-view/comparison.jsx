import { render } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { ContentSwitcher } from "../../packages/components-preact/src/ContentSwitcher.tsx";
import { paintedSizes } from "./painted.js";

const pixels = value => new Intl.NumberFormat("fr", { maximumFractionDigits: 1 }).format(value);
const card = m => m && Math.round(m.width) + " × " + Math.round(m.height);
const title = m => m && pixels(m.title);

function Comparison() {
  const [theme, setTheme] = useState("light");
  const [measurements, setMeasurements] = useState([]);
  const content = useRef(null);
  useLayoutEffect(() => {
    const measure = () => setMeasurements([...content.current.querySelectorAll("section")].map(pair =>
      [...pair.querySelectorAll(".sample > svg")].map(paintedSizes)));
    const observer = new ResizeObserver(measure);
    observer.observe(content.current);
    document.fonts.ready.then(measure);
    return () => observer.disconnect();
  }, []);
  return <>
    <header>
      <h1><a href="index.html">Galerie</a> <span aria-hidden="true">/</span> Taille des cartes</h1>
      <ContentSwitcher size="sm" aria-label="Thème" value={theme}
        items={[{ id: "light", label: "Clair" }, { id: "dark", label: "Sombre" }]}
        onChange={value => { document.documentElement.dataset.colorMode = value; setTheme(value); }} />
    </header>
    <main ref={content} className="comparison">
      <h2>Les cartes à 100 %</h2>
      <p>Les deux colonnes montrent les mêmes données dans DiagramView. Le navigateur mesure les dessins affichés, en pixels CSS.
        Sur un petit écran, faites défiler les dessins pour les comparer à 100 %.</p>
      <div className="measurements">
        <table>
          <thead><tr><th rowSpan="2">Dessin</th><th colSpan="2">Avant</th><th colSpan="2">Après</th></tr>
            <tr><th>Carte</th><th>Titre</th><th>Carte</th><th>Titre</th></tr></thead>
          <tbody>{samples.map(({ name }, i) => {
            const [before, after] = measurements[i] ?? [];
            return <tr key={name}><th scope="row"><a href={"#ex-" + i}>{name}</a></th>
              <td>{card(before)}</td><td>{title(before)}</td>
              <td>{card(after)}</td><td>{title(after)}</td></tr>;
          })}</tbody>
        </table>
      </div>
      <p>La limite reprend celle des scènes Atlas existantes. Une carte de référence mesure environ 285 × 124 px, avec un titre de 20 px.
        Les groupes entourent leur contenu. Un texte long peut ajouter des lignes à une carte.</p>
      {samples.map(({ name, pair }, index) => <section id={"ex-" + index} key={name}>
        <h2>{name}</h2>
        {pair.map((html, i) => <div key={i}>
          <h3>{i ? "Après" : "Avant"}</h3>
          <div className="sample st-diagramView-stage" tabIndex={0} role="region" aria-label={name + (i ? " après" : " avant")}
            dangerouslySetInnerHTML={{ __html: html }} />
        </div>)}
      </section>)}
    </main>
  </>;
}
render(<Comparison />, document.body);
