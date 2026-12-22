/**
 * The synthetic dossier of the DecisionDossier page: a made-up platform chooses
 * where its event journal lives. Every figure is invented. The scenes are the
 * ones of the diagram family pages, so the dossier shows the same drawings.
 */
import type { DossierDiagramVisual, DossierDocument } from "@sentropic/diagram-canvas/decision-dossier";
import { archimateDocument, archimatePresentation } from "$lib/diagram-scenes/archimateScene";
import { dataflowDocument } from "$lib/diagram-scenes/dataflowScene";
import { erdDocument } from "$lib/diagram-scenes/erdScene";
import { overviewDocument, overviewHints, overviewPresentation } from "$lib/diagram-scenes/overviewScene";
import { sequenceDocument, sequencePresentation } from "$lib/diagram-scenes/sequence";
import journalConsole from "./journal-console.png";

const diagram = (
  id: string,
  title: string,
  scene: object,
  more: { caption?: string; presentation?: object; hints?: object; collapsed?: readonly string[] } = {}
): DossierDiagramVisual => ({ id, kind: "diagram", title, scene, ...more }) as DossierDiagramVisual;

export const sampleDossier: DossierDocument = {
  ref: "decision:journal-des-evenements",
  cursor: "tour:1",
  title: "Où conserver le journal des événements ?",
  subject:
    "Le journal grossit de **40 Go par mois** et ralentit la base. Deux réponses sont attendues : le lieu de stockage et la durée de conservation.",
  context: {
    body: "Aujourd’hui, le service `Journal` écrit dans la même base que les commandes.\n\n- Les sauvegardes de la base durent deux heures de plus qu’en janvier.\n- Les recherches portent surtout sur les trente derniers jours.",
    visuals: [
      diagram("plateforme", "La plateforme aujourd’hui", overviewDocument, {
        caption: "Les trois zones se replient et se déplient.",
        presentation: overviewPresentation,
        hints: overviewHints
      })
    ]
  },
  questions: [
    {
      id: "stockage",
      shortTitle: "Lieu de stockage",
      question: "Où écrire les nouveaux événements ?",
      body: "Les deux options gardent le même format d’événement. Seul le lieu d’écriture change.",
      visuals: [
        {
          id: "cout-mensuel",
          kind: "chart",
          title: "Coût mensuel estimé après un an, en euros",
          chart: "bar",
          props: {
            data: [
              { label: "Base actuelle", value: 410 },
              { label: "Stockage objet", value: 95 }
            ],
            orientation: "horizontal",
            height: 180,
            dataLabels: true
          }
        }
      ],
      options: [
        {
          id: "objet",
          label: "Un stockage objet dédié",
          body: "Les événements partent dans des fichiers datés. La console de recherche lit ces fichiers.",
          consequence: "Une semaine de travail, puis la base cesse de grossir.",
          visuals: [
            {
              id: "console",
              kind: "image",
              title: "Maquette de la console",
              src: journalConsole,
              alt: "Console du journal : un champ de filtre et six événements avec leur heure, leur émetteur et leur taille.",
              width: 1320,
              height: 743
            }
          ]
        },
        {
          id: "base",
          label: "La base actuelle",
          body: "Rien ne change dans le code. Il faut agrandir le disque avant l’été.",
          consequence: "Aucun travail maintenant. Les sauvegardes continuent de s’allonger."
        }
      ],
      recommendedOptionId: "objet",
      recommendation: "Le stockage objet coûte quatre fois moins et sépare le journal des commandes."
    },
    {
      id: "conservation",
      shortTitle: "Durée de conservation",
      question: "Combien de temps garder les événements ?",
      visuals: [
        {
          id: "volume",
          kind: "chart",
          title: "Volume cumulé du journal, en gigaoctets",
          chart: "line",
          props: {
            data: [
              { x: "janv.", y: 40 },
              { x: "mars", y: 120 },
              { x: "mai", y: 200 },
              { x: "juil.", y: 280, forecast: true },
              { x: "sept.", y: 360, forecast: true },
              { x: "nov.", y: 440, forecast: true }
            ],
            height: 220
          }
        }
      ],
      options: [
        { id: "un-an", label: "Un an", consequence: "Environ 480 Go gardés en permanence." },
        { id: "trois-ans", label: "Trois ans", consequence: "Environ 1,4 To, utile si un audit remonte loin." },
        { id: "trente-jours", label: "Trente jours", consequence: "40 Go, mais plus aucune comparaison d’une année à l’autre." }
      ],
      recommendedOptionId: "un-an",
      recommendation: "Un an couvre les recherches observées et une clôture annuelle."
    }
  ],
  annexes: [
    {
      id: "indicateur",
      title: "Indicateur suivi",
      visuals: [
        {
          id: "sauvegarde",
          kind: "component",
          title: "Composant vivant fourni par la page",
          name: "KpiCard",
          props: { label: "Durée de la sauvegarde", value: 5.5, unit: "h", locale: "fr" }
        }
      ]
    },
    {
      id: "metier",
      title: "Vue ArchiMate",
      visuals: [diagram("archimate", "Du métier à l’infrastructure", archimateDocument, { presentation: archimatePresentation })]
    },
    { id: "flux", title: "Flux de données", visuals: [diagram("flux-donnees", "Le trajet des données", dataflowDocument)] },
    { id: "tables", title: "Modèle de données", visuals: [diagram("tables-commandes", "Les tables de commandes", erdDocument)] },
    {
      id: "echanges",
      title: "Échanges entre services",
      visuals: [diagram("sequence", "Une requête, message par message", sequenceDocument, { presentation: sequencePresentation })]
    }
  ]
};
