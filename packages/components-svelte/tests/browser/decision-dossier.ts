import { mount } from "svelte";
import { sampleDossier } from "../../../../apps/docs/src/lib/decision-dossier/sample";
import DecisionDossier from "../../src/lib/DecisionDossier.svelte";
import KpiCard from "../../src/lib/KpiCard.svelte";
import { browserDossierStorage } from "../../src/lib/decision-dossier";

const answers: string[] = [];
Object.assign(window, { answers });
mount(DecisionDossier, {
  target: document.querySelector("#dossier")!,
  props: {
    document: sampleDossier,
    components: { KpiCard },
    storage: browserDossierStorage(),
    readOnly: new URLSearchParams(location.search).has("readonly"),
    onAnswer: ({ yaml }) => answers.push(yaml),
  },
});
