# Retracer un score d’évaluation

Le [dossier synthétique](../packages/elements/examples/eval-lineage/fixture.mjs) suit le **score vérifié** jusqu’à la vérification, à sa consigne, à sa référence et aux sorties en cache de l’extraction. Une relecture utilise le même cache avec son propre identifiant d’exécution. Le score de production apparaît dans la table comme comparaison, avec sa preuve de promotion. Les noms, agrégats, empreintes et preuves du jeu d’exemple sont fictifs.

## Ouvrir le dossier et le rapport hors ligne

Depuis le dépôt où les dépendances sont installées, compiler Elements et générer les deux documents avec son kit Focus.

```sh
node scripts/ensure-theme-dists.mjs --workspaces=@sentropic/design-system-elements
node packages/elements/examples/eval-lineage/build.mjs
h2a focus check tmp/eval-lineage/decision.json
h2a focus check tmp/eval-lineage/report.json
```

Ouvrir `tmp/eval-lineage/decision.html` ou `tmp/eval-lineage/report.html` dans un navigateur. Tous les agrégats et le kit sont embarqués. Le panneau **Relations et preuves** inclut les comparaisons. **Nœuds et provenance** donne chaque identifiant, l’empreinte complète et les preuves, même quand l’ascendance manque. L’empreinte est groupée en blocs de quatre caractères dans la table et disponible d’un seul tenant dans le même volet.

Pour un hôte sans moteur de diagramme, `report-tables.html` conserve les mêmes preuves et tableaux.

## Intégrer la provenance

```ts
import { buildEvalLineage, formatEvalLineageMarkdown } from "@sentropic/design-system-elements";

const provenance = buildEvalLineage(aggregates, { documentKey: "evaluation-pilot" });
const diagram = {
  kind: "diagram",
  id: "lineage",
  targetRef: dossierRef,
  alt: "Pilote synthétique · extraction, vérification et relecture",
  syntax: "mermaid",
  source: 'flowchart LR\n  E["Extraction"] --> V["Vérification"]',
  scene: provenance.scene,
};
const textPreview = formatEvalLineageMarkdown(provenance);
```

Pour `uses` et `reuses`, fournir l’entrée dans `from` et le consommateur dans `to`. Les relations `compared-with` sont symétriques et figurent dans le tableau. Renseigner `missingReason` quand une source historique n’a pas de parent connu, et donner à `statusEvidenceId` la preuve de promotion d’un résultat de production. Conserver les tables complètes `nodeRows` et `edgeRows` dans l’annexe, y compris lorsque l’aperçu Markdown atteint sa limite de 4 096 octets.

Pour monter le dossier dans Svelte, React, Vue ou Angular, charger la feuille `focus-kit/renderer/dossier.css` et appeler le même adaptateur sur l’élément hôte.

```ts
import { mountDossier } from "@sentropic/design-system-elements/dossier-mount";

const mount = mountDossier(host);
mount.render(dossier, { lineage: new Map([[diagram.id, provenance]]) });
// Appeler mount.destroy() au démontage de l’hôte.
```

Le [témoin navigateur](../packages/elements/tests/browser/eval-lineage/main.mjs) montre les points de montage des quatre frameworks. Les flèches du clavier parcourent les nœuds par ordre topologique. Entrée ou Espace épingle leur lecture et Échap l’efface. Le lecteur peut aussi ouvrir les annexes de provenance depuis le dossier hors ligne.

## Lire la couverture et D4

Le [même exemple](../packages/elements/examples/eval-lineage/fixture.mjs) fournit une enveloppe `BarChart` déjà prise en charge par `<st-bar-chart>`. Les barres horizontales partent de zéro et affichent les valeurs numériques pour les exécutions au dénominateur connu et positif. La table donne les sorties évaluées et admissibles, y compris le pilote sans sortie et l’exécution au dénominateur manquant. Elle donne séparément les positifs manqués et les positifs de référence. **Échec**, **Réussi** et **Non évalué** explicitent D4. Le contrôle utilise le nombre exact de positifs manqués.

[Capture de référence claire 16:9](eval-lineage/1280x720-light.png) · [Sombre 16:9](eval-lineage/1280x720-dark.png) · [Clair 9:16](eval-lineage/360x640-light.png) · [Sombre 9:16](eval-lineage/360x640-dark.png)

Pour vérifier les captures comme en CI, utiliser Chrome for Testing 159.0.8154.6 sous Linux x64 et indiquer son chemin absolu dans `CHROME_BIN`. Après avoir compilé Elements, lancer les commandes ci-dessous. Pour actualiser les captures après un changement de rendu voulu, remplacer `--verify-goldens` par `--update-goldens`.

```sh
npm --workspace @sentropic/design-system-elements run build:browser
bash packages/elements/tests/browser/eval-lineage-fonts.sh
CHROME_BIN=/chemin/vers/chrome node packages/elements/tests/browser/eval-lineage.mjs --verify-goldens
```
