import type { Graph } from "../../src/views/model.js";

export function gardenTypeKey(locale: string): Graph {
  const fr = locale === "fr";
  return {
    cards: [
      { id: "garden", type: "facility", title: fr ? "Serre" : "Greenhouse",
        marker: { kind: "archimate", name: "facility" } },
      { id: "water", type: "application-component", title: fr ? "Arrosage" : "Watering",
        parent: "garden", marker: { kind: "archimate", name: "application-component" }, tone: "blue", pins: { surfaceTint: true } },
      { id: "logs", type: "application-component", title: fr ? "Journal" : "Logbook",
        parent: "garden", marker: { kind: "archimate", name: "application-component" } },
      { id: "wire", type: "communication-network", title: fr ? "Réseau local" : "Local network",
        parent: "garden", marker: { kind: "archimate", name: "communication-network" } },
      { id: "keeper", type: "business-actor", title: fr ? "Jardinière" : "Gardener",
        marker: { kind: "archimate", name: "business-actor" }, tone: "blue", pins: { surfaceTint: true } },
      { id: "harvest", type: "business-process", title: fr ? "Récolte" : "Harvest",
        marker: { kind: "archimate", name: "business-process" } },
      { id: "schedule", type: "application-process", title: fr ? "Planification" : "Scheduling",
        marker: { kind: "archimate", name: "application-process" } },
      { id: "notes", type: "note", title: fr ? "Carnet de terrain" : "Field notes",
        marker: { kind: "icon", name: "base" } },
    ],
    links: [
      { id: "checks", from: "keeper", to: "water", type: "association", label: fr ? "Vérifie" : "Checks" },
      { id: "records", from: "water", to: "logs", type: "flow", label: fr ? "Consigne" : "Logs" },
      { id: "plans", from: "schedule", to: "harvest", type: "flow", label: fr ? "Planifie" : "Plans" },
      { id: "observes", from: "keeper", to: "notes", type: "association", label: fr ? "Note" : "Notes" },
    ],
    legend: [{ label: fr ? "Suivi quotidien" : "Daily monitoring", tone: "blue" }],
  };
}
