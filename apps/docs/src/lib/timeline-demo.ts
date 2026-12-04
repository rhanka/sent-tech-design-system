import type { TimelineEntry, TimelineLane, TimelineLocale, TimelineMoment } from "@sentropic/design-system-svelte";

export function timelineDemo(locale: TimelineLocale, assets: string) {
  const fr = locale === "fr";
  const copy = fr ? {
    moments: ["Tracé des liens", "Titre et description", "Disposition repliée", "Contraste insuffisant", "Légende de coin", "Vérification finale"],
    lanes: ["Connecteurs", "Cartes", "Légende"],
    summaries: ["Le tracé suit le centre des ports.", "Le titre et la description restent visibles au repli.", "Une seule légende, placée dans un coin."],
    validated: "Validé",
    partial: "Partiel",
    descriptions: [
      "Le tracé part du centre de chaque port et suit les angles droits.",
      "Le titre et la description restent visibles dans la même carte.",
      "Les cartes se réagencent quand un groupe est replié.",
      "La première palette ne permet pas de distinguer les états.",
      "La légende apparaît dans un coin à la demande.",
      "Les libellés restent lisibles en thème clair et sombre."
    ]
  } : {
    moments: ["Connector routing", "Title and description", "Collapsed layout", "Insufficient contrast", "Corner legend", "Final review"],
    lanes: ["Connectors", "Cards", "Legend"],
    summaries: ["Routes start at the centre of each port.", "The title and description stay visible when collapsed.", "One legend, placed in a corner."],
    validated: "Validated",
    partial: "Partial",
    descriptions: [
      "Routes start at the centre of each port and follow right angles.",
      "The title and description stay visible within the same card.",
      "Cards reflow when a group collapses.",
      "The first palette makes the states hard to distinguish.",
      "The legend appears in a corner on demand.",
      "Labels remain readable in the light and dark themes."
    ]
  };

  const dates = ["2026-10-16", "2026-10-29", "2026-11-08", "2026-11-18", "2026-11-26", "2026-12-02"];
  const images = ["connectors", "cards", "layout", "contrast", "legend", "review"];
  const moments: TimelineMoment[] = dates.map((date, index) => ({
    id: `decision-${index + 1}`,
    number: index + 1,
    date,
    label: copy.moments[index],
    description: copy.descriptions[index],
    thumbnail: `${assets}/${images[index]}.png`
  }));
  const lanes: TimelineLane[] = ["connectors", "cards", "legend"].map((id, index) => ({
    id,
    name: copy.lanes[index],
    thumbnail: `${assets}/${id}.png`,
    badge: index === 1
      ? { tone: "warning", label: copy.partial }
      : { tone: "success", label: copy.validated },
    validated: copy.summaries[index]
  }));
  const entries: TimelineEntry[] = [
    { lane: "connectors", moment: "decision-1", status: "rule" },
    { lane: "connectors", moment: "decision-4", status: "rejected" },
    { lane: "connectors", moment: "decision-6", status: "validated" },
    { lane: "cards", moment: "decision-2", status: "validated" },
    { lane: "cards", moment: "decision-3", status: "partial" },
    { lane: "cards", moment: "decision-6", status: "rule" },
    { lane: "legend", moment: "decision-4", status: "rejected" },
    { lane: "legend", moment: "decision-5", status: "rule" },
    { lane: "legend", moment: "decision-6", status: "validated" }
  ];

  return { moments, lanes, entries, locale };
}
