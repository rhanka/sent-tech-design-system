// One fictional neighbourhood library. Each drawing has its own data, and
// switching notation keeps those data intact. The editable projects live
// alongside the documentation example.
const card = (id, type, title, parent, more) => ({ id, type, title, parent, ...more });
const icon = name => ({ kind: "icon", name });
const graph = (cards, links, extra) => ({
  cards, links: links.map(([from, to, label, type = "flow", ends], i) =>
    ({ id: "link-" + i, from, to, label, type, ends })), ...extra,
});

const architecture = graph([
  card("desk", "zone", "Publications", undefined, { marker: icon("document") }),
  card("library", "actor", "Bibliothèque", "desk", { kicker: "Équipe", subtitle: "Choix des livres", marker: icon("people"), tone: "category1", rank: 0, pins: { cell: true } }),
  card("publisher", "role", "Éditeur", "desk", { kicker: "Partenaire", subtitle: "Envoi des titres", marker: icon("user"), tone: "category5", rank: 1, pins: { cell: true } }),
  card("archive", "store", "Archives", undefined, { kicker: "Fonds local", subtitle: "Dépôt des ouvrages", marker: icon("base"), tone: "category7", rank: 2, pins: { cell: true } }),
], [["library", "publisher", "sélection"], ["publisher", "archive", "livres"]]);

const workflow = graph([
  card("branch", "pool", "Bibliothèque"),
  card("counter", "lane", "Accueil", "branch"),
  card("shelves", "lane", "Réserve", "branch"),
  card("request", "event-start", "Demande", "counter", { rank: 0 }),
  card("search", "user-task", "Vérifier le prêt", "counter", { rank: 1 }),
  card("pick", "manual-task", "Sortir le livre", "shelves", { rank: 2 }),
  card("notify", "send-task", "Prévenir Léa", "counter", { rank: 3 }),
  card("end", "event-end", "Livre prêt", "counter", { rank: 4 }),
], [["request", "search"], ["search", "pick"], ["pick", "notify"], ["notify", "end"]]);

const dataflow = graph([
  card("sources", "stage", "Collecte"), card("catalogue", "stage", "Catalogue"), card("sites", "stage", "Diffusion"),
  card("buy", "component", "Achats", "sources", { marker: icon("document") }),
  card("gift", "component", "Dons", "sources", { marker: icon("people") }),
  card("books", "store", "Notices", "catalogue", { marker: icon("base") }),
  card("public", "service", "Site web", "sites", { marker: icon("web") }),
  card("local", "service", "Borne", "sites", { marker: icon("window") }),
], [["buy","books","titres"], ["gift","books","auteurs"], ["books","public","extraits"], ["books","local","cotes"]]);

const sequence = graph([
  card("lea", "actor", "Léa", undefined, { tone: "category5" }),
  card("portal", "service", "Portail", undefined, { tone: "category1" }),
  card("catalogue", "component", "Catalogue", undefined, { tone: "category1" }),
], [
  ["lea", "portal", "Chercher un roman"], ["portal", "catalogue", "Vérifier le stock"],
  ["catalogue", "portal", "Un exemplaire", "return"], ["portal", "lea", "Proposer le retrait", "return"],
  ["lea", "portal", "Réserver"], ["portal", "lea", "Confirmer", "return"],
], { legend: [{ tone: "category5", label: "Lectrice" }, { tone: "category1", label: "Applications" }] });

const lifecycle = graph([
  card("ready", "state", "Disponible", undefined, { rank: 0, pins: { mark: "initial" } }),
  card("held", "state", "Réservé", undefined, { rank: 1 }),
  card("out", "state", "Emprunté", undefined, { rank: 2 }),
  card("late", "state", "En retard", undefined, { rank: 2, order: 1 }),
  card("back", "state", "Rendu", undefined, { rank: 3, pins: { mark: "final" } }),
], [["ready", "held", "demande"], ["held", "out", "retrait"], ["out", "back", "retour"], ["out", "late", "21 jours"], ["late", "back", "dépôt"]]);

// Exercise the real ERD field and cardinality painters.
const entities = {}, ports = {};
function table(name, rank, columns) {
  const id = "entity:" + name;
  const text = value => ({ kind: "text", value });
  entities[id] = { id, profile: "erd@1", type: "entity", attributes: { name: text(name) } };
  columns.forEach(([field, type, target], ordinal) => {
    const key = "port:" + name + "." + field;
    ports[key] = { id: key, owner: id, type: "field", name: field, direction: "bidirectional", labels: [],
      attributes: { dataType: text(type), ordinal: { kind: "number", value: ordinal }, nullable: { kind: "boolean", value: false },
        ...(!ordinal && { pk: { kind: "boolean", value: true } }),
        ...(target && { fk: { kind: "reference", target: "port:" + target + ".id" } }) } };
  });
  return card(name, "entity", name, undefined, { rank, order: 0, pins: { document: { entities, ports }, entity: id } });
}
const erd = graph([
  table("lecteur", 0, [["id","int"], ["nom","texte"], ["courriel","texte"]]),
  table("pret", 1, [["id","int"], ["lecteur_id","int","lecteur"], ["livre_id","int","livre"], ["retour","date"]]),
  table("livre", 2, [["id","int"], ["titre","texte"], ["auteur","texte"]]),
], [["lecteur", "pret", "effectue", "relationship", ["1","0..n"]], ["livre", "pret", "concerne", "relationship", ["1","0..n"]]]);

const classes = graph([
  card("work", "class", "Ouvrage", undefined, { rank: 0, order: .5, rows: [
    { name: "− titre", type: "Texte", section: "a" }, { name: "+ réserver()", section: "m" }] }),
  card("book", "class", "Livre", undefined, { rank: 1, order: 0, rows: [{ name: "− pages", type: "Entier" }] }),
  card("audio", "class", "Livre audio", undefined, { rank: 1, order: 1, rows: [{ name: "− durée", type: "Minutes" }] }),
], [["book", "work", undefined, "inherits"], ["audio", "work", undefined, "inherits"]]);

const tree = graph([
  card("main", "org", "Bibliothèque"),
  card("visits", "org", "Accueil", "main"), card("events", "org", "Ateliers", "main"),
  ...[["Inès", "visits", "Inscriptions"], ["Joël", "visits", "Prêts"], ["Mina", "events", "Lecture"], ["Louis", "events", "Écriture"]]
    .map(([name, parent, subtitle]) => card(name, "person", name, parent, { subtitle, marker: { kind: "avatar", initials: name[0] } })),
], []);

const timeline = graph([
  card("hall", "lane", "Entrée"), card("room", "lane", "Salle de lecture"),
  ...[["hall","Ouverture",0,"9 h"],["room","Conte",15,"9 h 15"],["room","Discussion",35,"9 h 35"],
    ["hall","Goûter",45,"9 h 45"],["room","Dédicaces",60,"10 h"]]
    .map(([parent, title, start, when], i) => card("time-" + i, "milestone", title, parent, { start, when })),
], [], { axis: { unit: "clock", base: 540 } });

// A small, authored BPMN plane. The positions and bends are read from DI.
const file = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" targetNamespace="urn:bibliotheque">
  <collaboration id="c"><participant id="pool" name="Bibliothèque" processRef="loan"/></collaboration>
  <process id="loan">
    <laneSet id="lanes">
      <lane id="desk" name="Accueil"><flowNodeRef>start</flowNodeRef><flowNodeRef>scan</flowNodeRef></lane>
      <lane id="stock" name="Rayons"><flowNodeRef>sort</flowNodeRef><flowNodeRef>end</flowNodeRef></lane>
    </laneSet>
    <startEvent id="start" name="Retour"/>
    <userTask id="scan" name="Scanner le livre"/>
    <manualTask id="sort" name="Ranger le livre"/>
    <endEvent id="end" name="Disponible"/>
    <sequenceFlow id="a" sourceRef="start" targetRef="scan"/>
    <sequenceFlow id="b" sourceRef="scan" targetRef="sort"/>
    <sequenceFlow id="d" sourceRef="sort" targetRef="end"/>
  </process>
  <bpmndi:BPMNDiagram id="returns"><bpmndi:BPMNPlane id="plane" bpmnElement="c">
  ${[["pool",0,0,710,380],["desk",30,0,680,190],["stock",30,190,680,190],["start",125,70,50,50],
    ["scan",240,55,120,80],["sort",425,245,120,80],["end",610,260,50,50]].map(([id,x,y,w,h]) =>
    `<bpmndi:BPMNShape id="di_${id}" bpmnElement="${id}"><dc:Bounds x="${x}" y="${y}" width="${w}" height="${h}"/></bpmndi:BPMNShape>`).join("")}
  ${[["a",[175,95],[240,95]],["b",[360,95],[485,95],[485,245]],["d",[545,285],[610,285]]].map(([id,...points]) =>
    `<bpmndi:BPMNEdge id="di_${id}" bpmnElement="${id}">${points.map(([x,y]) => `<di:waypoint x="${x}" y="${y}"/>`).join("")}</bpmndi:BPMNEdge>`).join("")}
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</definitions>`;

export const views = [
  ["architecture", "Architecture", "Du choix des titres au dépôt des livres", architecture],
  ["workflow", "Étapes", "Préparer une réservation", workflow],
  ["dataflow", "Flux de données", "Mettre à jour le catalogue", dataflow],
  ["sequence", "Séquence", "Réserver un roman en ligne", sequence],
  ["lifecycle", "Cycle de vie", "Suivre un exemplaire", lifecycle],
  ["erd", "Tables", "Enregistrer les prêts", erd],
  ["class", "Classes", "Distinguer les formats d’un ouvrage", classes],
  ["tree", "Arbre", "Rencontrer l’équipe de quartier", tree],
  ["timeline", "Chronologie", "Une matinée avec une autrice", timeline],
  ["file", "Plan du fichier", "Retour d’un livre · retour.bpmn", file],
].map(([layout, label, title, scene]) => ({ layout, label, title, scene }));
