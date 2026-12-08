// Plate data for RD-03: one function per plate file (RECIPE §1). All
// content copied from ../missing-targets/SPEC.md (§3–§11). Captions carry
// « cible proposée, non validée » by directory + dossier, never painted.
const { world, portOf, route, linkSvg, pillR7, cardOrigin, zone, legend, legendHeight } = require('./r7.cjs');
const A = require('./archimate.cjs');
const B = require('./bpmn.cjs');
const C = require('./charts.cjs');

function geo() { return { nodes: [], pills: [], links: [], tabs: [], ends: [], borderKind: 'card' }; }

// SPEC §2 S-1/F-19 (§11.20): the element outline whose painted stroke is
// reported as `paintedBorder`. T-M1 draws compact cards, T-M8 specimen stubs.

function nodeRect(x, y, w, h) { return { x, y, w, h }; }

// Registers a link + its route, returns svg.
function L(g, id, from, fromSpec, to, toSpec, via, opts) {
  const a = portOf(from, fromSpec, id), b = portOf(to, toSpec, id);
  const pts = route(a, b, via);
  const svg = linkSvg(pts, Object.assign({ id, fromId: from.id || '', toId: to.id || '' }, opts), opts.roles);
  g.links.push({ id, points: pts, start: opts.start, end: opts.end, from: from.id || '', to: to.id || '' });
  return svg;
}

function pill(g, cx, cy, text, linkId, roles) {
  const p = pillR7(cx, cy, text, roles);
  g.pills.push({ cx, cy, w: p.geom.w, h: p.geom.h, linkId });
  return p.svg;
}

function mid(pts, i, j) {
  // midpoint of segment i..j
  return [(pts[i][0] + pts[j][0]) / 2, (pts[i][1] + pts[j][1]) / 2];
}

function pillOn(g, linkPts, text, linkId, roles, seg) {
  const m = seg ? mid(linkPts, seg[0], seg[seg.length - 1])
    : [(linkPts[0][0] + linkPts[linkPts.length - 1][0]) / 2, (linkPts[0][1] + linkPts[linkPts.length - 1][1]) / 2];
  return pill(g, m[0], m[1], text, linkId, roles);
}

// ---------------------------------------------------------------------------
// T-M1 — A-01 wide architecture with statuses (SPEC §3)
// ---------------------------------------------------------------------------

function tM1(roles, numbers) {
  const g = geo();
  let svg = '';
  const zRoles = roles;
  const z1 = zone({ x: 0, y: 0, w: 1632, h: 1154 }, 0, { title: 'Atelier de prêt', subtitle: 'Composants gérés par nos dépôts' }, zRoles);
  svg += z1.svg; g.nodes.push({ ...z1.rect, kind: 'zone' });
  const z2 = zone({ x: 16, y: 144, w: 384, h: 676 }, 1, { title: 'Accueil', subtitle: 'Ce que voit l’emprunteur' }, zRoles);
  svg += z2.svg; g.nodes.push({ ...z2.rect, kind: 'zone' });
  const z3 = zone({ x: 640, y: 144, w: 976, h: 994 }, 1, { title: 'Registre', subtitle: 'Ce que tient l’atelier' }, zRoles);
  svg += z3.svg; g.nodes.push({ ...z3.rect, kind: 'zone' });
  const z4 = zone({ x: 1872, y: 462, w: 384, h: 676 }, 0, { title: 'Services tiers', subtitle: 'Ce que l’atelier ne gère pas' }, zRoles);
  svg += z4.svg; g.nodes.push({ ...z4.rect, kind: 'zone' });

  const cards = [
    ['guichet', 32, 288, { kicker: 'PORTAIL', title: 'Guichet', desc: ['Reçoit la demande de prêt'], status: 'existing', origin: 'guichet-web', glyph: 'frontend' }],
    ['borne', 32, 606, { kicker: 'PORTAIL', title: 'Borne', desc: ['Délivre l’outil réservé'], status: 'new', origin: 'guichet-web › borne', glyph: 'frontend' }],
    ['reservation', 656, 288, { kicker: 'MODULE', title: 'Réservation', desc: ['Inscrit la réservation'], status: 'existing', origin: 'registre › prêt › créer', glyph: 'backend' }],
    ['adhesion', 1248, 288, { kicker: 'MODULE', title: 'Adhésion', desc: ['Vérifie que l’emprunteur', 'est adhérent'], status: 'existing', origin: 'registre › adhésion', glyph: 'backend' }],
    ['journal', 656, 606, { kicker: 'STOCKAGE', title: 'Journal', desc: ['Conserve les prêts'], status: 'existing', origin: 'registre › journal', glyph: 'database' }],
    ['catalogue', 1248, 606, { kicker: 'STOCKAGE', title: 'Catalogue', desc: ['Tient la liste des outils'], status: 'existing', origin: 'registre › catalogue', glyph: 'database' }],
    ['rappel', 656, 924, { kicker: 'MODULE', title: 'Rappel', desc: ['Prévient avant', 'l’échéance'], status: 'new', origin: 'registre › rappel', glyph: 'backend' }],
    ['annuaire', 1888, 606, { kicker: 'SERVICE', title: 'Annuaire', desc: ['Confirme l’identité', 'de l’emprunteur'], status: 'third-party', origin: 'fédération › annuaire', glyph: 'cloud' }],
    ['messagerie', 1888, 924, { kicker: 'SERVICE', title: 'Messagerie', desc: ['Envoie le rappel', 'à l’emprunteur'], status: 'third-party', origin: 'hébergeur › courriel', glyph: 'cloud' }]
  ];
  const N = {};
  for (const [id, x, y, spec] of cards) {
    const c = cardOrigin(x, y, spec, roles, numbers, id);
    svg += c.svg; g.nodes.push({ ...c.rect, kind: 'card', id });
    N[id] = { ...c.rect, id };
  }

  const LG = [
    ['a', 'guichet', 'E', 'reservation', 'W', [], 'demande de prêt'],
    ['b', 'reservation', 'E', 'adhesion', 'W', [], 'emprunteur'],
    ['c', 'adhesion', 'E', 'annuaire', 'W', [{ axis: 'x', v: 1744 }], 'identité à vérifier'],
    ['d', 'reservation', 'S', 'journal', 'N', [], 'réservation'],
    ['e', 'journal', 'W', 'borne', 'E', [], 'code de retrait'],
    ['f', 'journal', 'E', 'catalogue', 'W', [], 'état de l’outil'],
    ['g', 'journal', 'S', 'rappel', 'N', [], 'échéances'],
    ['h', 'rappel', 'E', 'messagerie', 'W', [], 'rappel d’échéance']
  ];
  for (const [id, f, fs, tt, ts, via, label] of LG) {
    const a = portOf(N[f], fs, id), b = portOf(N[tt], ts, id);
    const pts = route(a, b, via);
    svg += linkSvg(pts, { id: id, fromId: f, toId: tt, dash: 'solid', start: 'none', end: 'arrow', under: roles.page, roles }, roles);
    g.links.push({ id, points: pts, start: 'none', end: 'arrow', from: f, to: tt });
    svg += pillOn(g, pts, label, id, roles, id === 'c' ? [1, 2] : null);
  }

  const leg = legend({ x: 2016, y: 0, w: 240, h: 191 }, 'Légende', [{
    title: '', entries: [
      statusSwatch('Existant', roles, 'card.surface', 'card.border'),
      statusSwatch('Nouveau', roles, 'status.new.fill', 'status.new.accent', '4 5'),
      statusSwatch('Tiers', roles, 'status.third.fill', 'status.third.border')
    ]
  }], roles, false);
  svg += leg.svg; g.nodes.push({ ...leg.rect, kind: 'legend' });
  g.borderKind = 'card';

  return { body: '<g data-body="">' + svg + '</g>', geo: g };
}

// ---------------------------------------------------------------------------
// ArchiMate helpers (SPEC §4–§7)
// ---------------------------------------------------------------------------

function amLegend(width, layerNames, relEntries, junctionNames, roles) {
  const sections = [
    { title: 'Couches', entries: layerNames.map(n => layerSwatch(n, roles)) },
    { title: 'Relations', entries: relEntries }
  ];
  if (junctionNames && junctionNames.length) {
    sections.push({ title: 'Jonctions', entries: junctionNames.map(n => ({ label: n, paint: { kind: 'junction', hollow: n === 'ou' } })) });
  }
  return { sections };
}

// SPEC §4 « Legend swatch forms » (F-18). A swatch carries the fill role and
// the border role of the element it stands for; it never takes its fill from
// its border role (that was the HEAD defect: `entryPaint` split a paint string
// and lost the fill, painting `stroke="undefined"`).
function statusSwatch(label, roles, fillRole, borderRole, dash) {
  return { label, paint: { kind: 'status', fill: roles[fillRole], border: roles[borderRole], fillRole, borderRole, dash } };
}

function layerSwatch(layer, roles, label) {
  return {
    label: label || layer,
    paint: { kind: 'layer', fill: roles['am.' + layer + '.fill'], border: roles['am.' + layer + '.border'],
      fillRole: 'am.' + layer + '.fill', borderRole: 'am.' + layer + '.border' }
  };
}

// Relation specimen (SPEC §4): line (0,14)–(56,14). A hollow end inside the
// legend is filled with the legend surface, never with the page (F-18).
function lineEntry(label, dash, start, end, roles) {
  return { label, paint: { kind: 'line', dash, start, end, under: roles['card.surface'] } };
}

// ---------------------------------------------------------------------------
// T-M2 — M-08 wide + narrow (SPEC §5)
// ---------------------------------------------------------------------------

const M2_ELEMENTS = {
  agent: ['business-role', 'Rôle métier', ['Agent de prêt'], ['Tient le guichet de l’atelier']],
  reserver: ['business-process', 'Processus métier', ['Réserver l’outil'], ['Bloque un outil pour une date']],
  retirer: ['business-process', 'Processus métier', ['Retirer l’outil'], ['Remet l’outil à l’emprunteur']],
  service: ['application-service', 'Service applicatif', ['Réservation d’outils'], ['Reçoit et confirme', 'les réservations']],
  registre: ['application-component', 'Composant applicatif', ['Registre'], ['Tient les prêts de l’atelier']],
  journal: ['data-object', 'Objet de données', ['Journal des prêts'], ['Une ligne par prêt']],
  hebergement: ['technology-service', 'Service technologique', ['Hébergement'], ['Fait tourner le registre']],
  serveur: ['node', 'Nœud', ['Serveur de l’atelier'], ['Machine installée à l’atelier']],
  programme: ['artifact', 'Artéfact', ['Programme du', 'registre'], ['Fichier installé sur le serveur']]
};

const M2_LINKS = [
  ['r1', 'agent', 'E', 'reserver', 'W', [], 'assignment', 'exécute'],
  ['r2', 'reserver', 'E', 'retirer', 'W', [], 'triggering', 'déclenche'],
  ['r3', 'service', 'N', 'reserver', 'S', [{ axis: 'y', v: 464 }], 'serving', 'sert'],
  ['r4', 'registre', 'W', 'service', 'E', [], 'realization', 'réalise'],
  ['r5', 'registre', 'E', 'journal', 'W', [], 'accessW', 'écrit'],
  ['r6', 'hebergement', 'N', 'registre', 'S', [{ axis: 'y', v: 856 }], 'serving', 'sert'],
  ['r7', 'serveur', 'W', 'hebergement', 'E', [], 'realization', 'réalise'],
  ['r8', 'serveur', 'E', 'programme', 'W', [], 'assignment', 'héberge']
];

const REL = {
  assignment: { dash: 'solid', start: 'dot-filled', end: 'arrow' },
  triggering: { dash: 'solid', start: 'none', end: 'arrow' },
  serving: { dash: 'solid', start: 'none', end: 'arrow-open' },
  realization: { dash: 'dashed', start: 'none', end: 'triangle-hollow' },
  accessW: { dash: 'dotted', start: 'none', end: 'arrow-open-sm' },
  accessR: { dash: 'dotted', start: 'arrow-open-sm', end: 'none' },
  accessRW: { dash: 'dotted', start: 'arrow-open-sm', end: 'arrow-open-sm' },
  accessN: { dash: 'dotted', start: 'none', end: 'none' },
  influence: { dash: 'dashed', start: 'none', end: 'arrow-open' },
  flow: { dash: 'dashed', start: 'none', end: 'arrow' },
  specialization: { dash: 'solid', start: 'none', end: 'triangle-hollow' },
  association: { dash: 'solid', start: 'none', end: 'none' },
  associationD: { dash: 'solid', start: 'none', end: 'arrow-half-open' },
  composition: { dash: 'solid', start: 'diamond-filled', end: 'none' },
  aggregation: { dash: 'solid', start: 'diamond-hollow', end: 'none' }
};

function m2LegendRoles(narrow, roles) {
  const relEntries = [
    lineEntry('Affectation', 'solid', 'dot-filled', 'arrow', roles),
    lineEntry('Déclenchement', 'solid', 'none', 'arrow', roles),
    lineEntry('Service rendu', 'solid', 'none', 'arrow-open', roles),
    lineEntry('Réalisation', 'dashed', 'none', 'triangle-hollow', roles),
    lineEntry('Accès en écriture', 'dotted', 'none', 'arrow-open-sm', roles)
  ];
  const layerNames = ['business', 'application', 'technology'];
  const layerLabels = { business: 'Métier', application: 'Application', technology: 'Technologie' };
  return {
    sections: [
      { title: 'Couches', entries: layerNames.map(n => layerSwatch(n, roles, layerLabels[n])) },
      { title: 'Relations', entries: relEntries }
    ]
  };
}

function tM2Wide(roles, numbers) {
  const g = geo();
  let svg = '';
  const bands = [
    [{ x: 0, y: 0, w: 1908, h: 360 }, 'Métier', 'Qui agit'],
    [{ x: 0, y: 392, w: 1908, h: 360 }, 'Application', 'Ce qui outille'],
    [{ x: 0, y: 784, w: 1908, h: 360 }, 'Technologie', 'Ce qui héberge']
  ];
  for (const [box, title, sub] of bands) {
    const b = A.band(box, title, sub, roles);
    svg += b.svg; g.nodes.push({ ...b.rect, kind: 'band' }); g.tabs.push(Object.assign({ kind: 'band' }, b.tab));
  }
  const pos = {
    agent: [40, 144], reserver: [724, 144], retirer: [1408, 144],
    service: [40, 536], registre: [724, 536], journal: [1408, 536],
    hebergement: [40, 928], serveur: [724, 928], programme: [1408, 928]
  };
  const N = {};
  for (const id of Object.keys(pos)) {
    const [cid, kick, title, body] = M2_ELEMENTS[id];
    const c = A.amCard(pos[id][0], pos[id][1], cid, kick, title, body, roles, numbers, id);
    svg += c.svg; g.nodes.push({ ...c.rect, kind: 'card', id }); N[id] = { ...c.rect, id };
  }
  for (const [id, f, fs, tt, ts, via, rel, label] of M2_LINKS) {
    const a = portOf(N[f], fs, id), b = portOf(N[tt], ts, id);
    const pts = route(a, b, via);
    svg += linkSvg(pts, { id: id, fromId: f, toId: tt, ...REL[rel], under: roles['am.grouping.fill'], roles }, roles);
    g.links.push({ id, points: pts, start: REL[rel].start, end: REL[rel].end, from: f, to: tt });
    // pill on the horizontal segment for elbowed ones
    const seg = pts.length > 2 ? [1, 2] : null;
    svg += pillOn(g, pts, label, id, roles, seg);
  }
  const leg = legend({ x: 1940, y: 0, w: 316, h: legendHeight(m2LegendRoles(false, roles).sections) }, 'Légende', m2LegendRoles(false, roles).sections, roles, false);
  svg += leg.svg; g.nodes.push({ ...leg.rect, kind: 'legend' });
  return { body: '<g data-body="">' + svg + '</g>', geo: g };
}

function tM3Wide(roles, numbers) {
  const g = geo();
  let svg = '';
  const E = {
    emprunteur: ['business-actor', 'Acteur métier', ['Emprunteur'], ['Adhérent qui emprunte', 'un outil'], [0, 0]],
    agent: ['business-role', 'Rôle métier', ['Agent de prêt'], ['Tient le guichet de l’atelier'], [898, 0]],
    guichet: ['application-interface', 'Interface applicative', ['Guichet en ligne'], ['Page ouverte aux adhérents'], [0, 320]],
    service: ['application-service', 'Service applicatif', ['Réservation d’outils'], ['Reçoit et confirme', 'les réservations'], [898, 320]],
    catalogue: ['data-object', 'Objet de données', ['Catalogue des outils'], ['Un article par outil'], [0, 784]],
    journal: ['data-object', 'Objet de données', ['Journal des prêts'], ['Une ligne par prêt'], [1796, 784]]
  };
  const N = {};
  for (const id of Object.keys(E)) {
    const [cid, kick, title, body, [x, y]] = E[id];
    const c = A.amCard(x, y, cid, kick, title, body, roles, numbers, id);
    svg += c.svg; g.nodes.push({ ...c.rect, kind: 'card', id }); N[id] = { ...c.rect, id };
  }
  const cont = A.amContainer({ x: 552, y: 640, w: 1152, h: 360 }, 'application-component', 'Composant applicatif', 'Registre', 'Tient les prêts de l’atelier', roles, numbers, 'registre');
  svg += cont.svg; g.nodes.push({ ...cont.rect, kind: 'container', id: 'registre', members: ['modresa', 'modretour'] });
  N.registre = cont.rect;
  const m1 = A.amCard(568, 784, 'application-component', 'Composant applicatif', ['Réservation'], ['Inscrit la réservation'], roles, numbers, 'modresa');
  svg += m1.svg; g.nodes.push({ ...m1.rect, kind: 'card', id: 'modresa' }); N.modresa = m1.rect;
  const m2 = A.amCard(1228, 784, 'application-component', 'Composant applicatif', ['Retour'], ['Enregistre le retour', 'de l’outil'], roles, numbers, 'modretour');
  svg += m2.svg; g.nodes.push({ ...m2.rect, kind: 'card', id: 'modretour' }); N.modretour = m2.rect;

  const links = [
    ['x1', 'guichet', 'N', 'emprunteur', 'S', 'serving', 'sert'],
    ['x2', 'service', 'N', 'agent', 'S', 'serving', 'sert'],
    ['x3', 'guichet', 'E', 'service', 'W', 'assignment', 'expose'],
    ['x4', 'registre', 'N', 'service', 'S', 'realization', 'réalise'],
    ['x5', 'modresa', 'W', 'catalogue', 'E', 'accessR', 'lit'],
    ['x6', 'modretour', 'E', 'journal', 'W', 'accessW', 'écrit'],
    ['x7', 'modresa', 'E', 'modretour', 'W', 'flow', 'prêt']
  ];
  for (const [id, f, fs, tt, ts, rel, label] of links) {
    const a = portOf(N[f], fs, id), b = portOf(N[tt], ts, id);
    const pts = route(a, b, []);
    svg += linkSvg(pts, { id: id, fromId: f, toId: tt, ...REL[rel], under: roles.page, roles }, roles);
    g.links.push({ id, points: pts, start: REL[rel].start, end: REL[rel].end, from: f, to: tt });
    svg += pillOn(g, pts, label, id, roles, null);
  }
  const relEntries = [
    lineEntry('Service rendu', 'solid', 'none', 'arrow-open', roles),
    lineEntry('Affectation', 'solid', 'dot-filled', 'arrow', roles),
    lineEntry('Réalisation', 'dashed', 'none', 'triangle-hollow', roles),
    lineEntry('Accès en lecture', 'dotted', 'arrow-open-sm', 'none', roles),
    lineEntry('Accès en écriture', 'dotted', 'none', 'arrow-open-sm', roles),
    lineEntry('Flux', 'dashed', 'none', 'arrow', roles),
    { label: 'Composition (emboîtée)', paint: { kind: 'composition', fill: roles['am.application.fill'], border: roles['am.application.border'], fillRole: 'am.application.fill', borderRole: 'am.application.border' } }
  ];
  // Legend frame height from its entries (r7.legendHeight): the recipe's own
  // pitch, so « Composition (emboîtée) » keeps its bottom padding (F-15 fixed
  // the width; the frame height follows the entries it holds).
  const m3Sections = [
    { title: 'Couches', entries: [layerSwatch('business', roles, 'Métier'), layerSwatch('application', roles, 'Application')] },
    { title: 'Relations', entries: relEntries }
  ];
  const leg = legend({ x: 1856, y: 0, w: 400, h: legendHeight(m3Sections) }, 'Légende', m3Sections, roles, false);
  svg += leg.svg; g.nodes.push({ ...leg.rect, kind: 'legend' });
  return { body: '<g data-body="">' + svg + '</g>', geo: g };
}

function tM3Narrow(roles, numbers) {
  const g = geo();
  let svg = '';
  const c1 = 16, c2 = 652;
  const relEntries = [
    lineEntry('Service rendu', 'solid', 'none', 'arrow-open', roles),
    lineEntry('Affectation', 'solid', 'dot-filled', 'arrow', roles),
    lineEntry('Réalisation', 'dashed', 'none', 'triangle-hollow', roles),
    lineEntry('Accès en lecture', 'dotted', 'arrow-open-sm', 'none', roles),
    lineEntry('Accès en écriture', 'dotted', 'none', 'arrow-open-sm', roles),
    lineEntry('Flux', 'dashed', 'none', 'arrow', roles),
    { label: 'Composition (emboîtée)', paint: { kind: 'composition', fill: roles['am.application.fill'], border: roles['am.application.border'], fillRole: 'am.application.fill', borderRole: 'am.application.border' } }
  ];
  const leg = legend({ x: 452, y: 0, w: 676, h: 380 }, 'Légende', [
    { title: 'Couches', entries: [
      { label: 'Métier', paint: { kind: 'layer', fill: roles['am.business.fill'], border: roles['am.business.border'],
        fillRole: 'am.business.fill', borderRole: 'am.business.border' } },
      { label: 'Application', paint: { kind: 'layer', fill: roles['am.application.fill'], border: roles['am.application.border'],
        fillRole: 'am.application.fill', borderRole: 'am.application.border' } }
    ] },
    { title: 'Relations', entries: relEntries }
  ], roles, true);
  svg += leg.svg; g.nodes.push({ ...leg.rect, kind: 'legend' });
  const E = {
    emprunteur: ['business-actor', 'Acteur métier', ['Emprunteur'], ['Adhérent qui emprunte', 'un outil'], [c1, 412]],
    agent: ['business-role', 'Rôle métier', ['Agent de prêt'], ['Tient le guichet de l’atelier'], [c2, 412]],
    guichet: ['application-interface', 'Interface applicative', ['Guichet en ligne'], ['Page ouverte aux adhérents'], [c1, 732]],
    service: ['application-service', 'Service applicatif', ['Réservation d’outils'], ['Reçoit et confirme', 'les réservations'], [c2, 732]],
    catalogue: ['data-object', 'Objet de données', ['Catalogue des outils'], ['Un article par outil'], [c1, 1532]],
    journal: ['data-object', 'Objet de données', ['Journal des prêts'], ['Une ligne par prêt'], [c2, 1532]]
  };
  const N = {};
  for (const id of Object.keys(E)) {
    const [cid, kick, title, body, [x, y]] = E[id];
    const c = A.amCard(x, y, cid, kick, title, body, roles, numbers, id);
    svg += c.svg; g.nodes.push({ ...c.rect, kind: 'card', id }); N[id] = { ...c.rect, id };
  }
  const cont = A.amContainer({ x: 0, y: 1052, w: 1128, h: 360 }, 'application-component', 'Composant applicatif', 'Registre', 'Tient les prêts de l’atelier', roles, numbers, 'registre');
  svg += cont.svg; g.nodes.push({ ...cont.rect, kind: 'container', id: 'registre', members: ['modresa', 'modretour'] });
  N.registre = cont.rect;
  const m1 = A.amCard(c1, 1196, 'application-component', 'Composant applicatif', ['Réservation'], ['Inscrit la réservation'], roles, numbers, 'modresa');
  svg += m1.svg; g.nodes.push({ ...m1.rect, kind: 'card', id: 'modresa' }); N.modresa = { ...m1.rect, id: 'modresa' };
  const m2 = A.amCard(c2, 1196, 'application-component', 'Composant applicatif', ['Retour'], ['Enregistre le retour', 'de l’outil'], roles, numbers, 'modretour');
  svg += m2.svg; g.nodes.push({ ...m2.rect, kind: 'card', id: 'modretour' }); N.modretour = { ...m2.rect, id: 'modretour' };

  const links = [
    ['x1', 'guichet', 'N', 'emprunteur', 'S', 'serving', 'sert', null],
    ['x2', 'service', 'N', 'agent', 'S', 'serving', 'sert', null],
    ['x3', 'guichet', 'E', 'service', 'W', 'assignment', 'expose', null]
  ];
  for (const [id, f, fs, tt, ts, rel, label] of links) {
    const a = portOf(N[f], fs, id), b = portOf(N[tt], ts, id);
    const pts = route(a, b, []);
    svg += linkSvg(pts, { id: id, fromId: f, toId: tt, ...REL[rel], under: roles.page, roles }, roles);
    g.links.push({ id, points: pts, start: REL[rel].start, end: REL[rel].end, from: f, to: tt });
    svg += pillOn(g, pts, label, id, roles, null);
  }
  // x4: leaves the container top edge at x 882 -> service.S
  {
    const from = { x: 882, y: 1052, w: 0, h: 0 }, to = N.service;
    const pts = [[882, 1052], [882, 932]];
    svg += linkSvg(pts, { id: 'x4', fromId: '', toId: 'service', ...REL.realization, under: roles.page, roles }, roles);
    g.links.push({ id: 'x4', points: pts, start: REL.realization.start, end: REL.realization.end, from, to });
    svg += pillOn(g, pts, 'réalise', 'x4', roles, null);
  }
  // x5, x6: nested card S -> data card N, pills at y 1472
  for (const [id, f, tt, label, rel] of [['x5', 'modresa', 'catalogue', 'lit', 'accessR'], ['x6', 'modretour', 'journal', 'écrit', 'accessW']]) {
    const a = portOf(N[f], 'S', id), b = portOf(N[tt], 'N', id);
    const pts = route(a, b, []);
    svg += linkSvg(pts, { id: id, fromId: f, toId: tt, ...REL[rel], under: roles.page, roles }, roles);
    g.links.push({ id, points: pts, start: REL[rel].start, end: REL[rel].end, from: f, to: tt });
    svg += pill(g, a.p[0], 1472, label, id, roles);
  }
  {
    const a = portOf(N.modresa, 'E', 'x7'), b = portOf(N.modretour, 'W', 'x7');
    const pts = route(a, b, []);
    svg += linkSvg(pts, { id: 'x7', fromId: 'modresa', toId: 'modretour', ...REL.flow, under: roles.page, roles }, roles);
    g.links.push({ id: 'x7', points: pts, start: REL.flow.start, end: REL.flow.end, from: 'modresa', to: 'modretour' });
    svg += pillOn(g, pts, 'prêt', 'x7', roles, null);
  }
  return { body: '<g data-body="">' + svg + '</g>', geo: g };
}

const M4_ELEMENTS = {
  facteur: ['driver', 'Facteur de motivation', ['Attente au guichet'], ['Les emprunteurs attendent', 'à l’ouverture']],
  objectif: ['goal', 'Objectif', ['Réduire le délai'], ['Retirer un outil', 'en moins de cinq minutes']],
  exigence: ['requirement', 'Exigence', ['Retrait hors', 'horaires'], ['Retirer un outil réservé', 'quand le guichet est fermé']],
  cap1: ['capability', 'Capacité', ['Retrait en', 'libre-service'], ['Retirer sans agent']],
  cap2: ['capability', 'Capacité', ['Guichet du soir'], ['Ouvrir le guichet en soirée']],
  lot1: ['work-package', 'Lot de travaux', ['Poser les casiers'], ['Installer les casiers de retrait']],
  lot2: ['work-package', 'Lot de travaux', ['Former les agents'], ['Apprendre aux agents', 'à gérer les casiers']],
  livrable: ['deliverable', 'Livrable', ['Casier opérationnel'], ['Casier posé, relié au registre']],
  plateau1: ['plateau', 'Plateau', ['Atelier actuel'], ['Retrait au guichet seulement']],
  plateau2: ['plateau', 'Plateau', ['Atelier équipé'], ['Atelier doté de casiers']],
  ecart: ['gap', 'Écart', ['Casiers manquants'], ['Ce qui sépare', 'les deux états de l’atelier']]
};

function m4LegendSections(roles) {
  const layers = [['motivation', 'Motivation'], ['strategy', 'Stratégie'], ['implementation', 'Mise en œuvre']];
  return [
    { title: 'Couches', entries: layers.map(([k, n]) => layerSwatch(k, roles, n)) },
    { title: 'Relations', entries: [
      lineEntry('Influence', 'dashed', 'none', 'arrow-open', roles),
      lineEntry('Réalisation', 'dashed', 'none', 'triangle-hollow', roles),
      lineEntry('Déclenchement', 'solid', 'none', 'arrow', roles),
      lineEntry('Association', 'solid', 'none', 'none', roles)
    ] },
    { title: 'Jonctions', entries: [
      { label: 'ou', paint: { kind: 'status', fill: roles.page, border: roles['am.junction.border'], fillRole: 'page', borderRole: 'am.junction.border' } },
      { label: 'et', paint: { kind: 'junction', hollow: false } }
    ] }
  ];
}

function m4Link(g, svgArr, id, from, fs, to, ts, via, rel, label, pillSeg, roles) {
  const a = portOf(from, fs, id), b = portOf(to, ts, id);
  const pts = route(a, b, via);
  svgArr.push(linkSvg(pts, { id: id, fromId: from.id||'', toId: to.id||'', ...REL[rel], under: roles['am.grouping.fill'], roles }, roles));
  g.links.push({ id, points: pts, start: REL[rel].start, end: REL[rel].end, from: from.id || '', to: to.id || '' });
  if (label) svgArr.push(pillOn(g, pts, label, id, roles, pillSeg));
}

function tM4Wide(roles, numbers) {
  const g = geo();
  let parts = [];
  const bands = [
    [{ x: 0, y: 0, w: 2412, h: 360 }, 'Motivation', 'Pourquoi changer'],
    [{ x: 0, y: 408, w: 2412, h: 360 }, 'Stratégie', 'Ce qu’il faut savoir faire'],
    [{ x: 0, y: 816, w: 2412, h: 680 }, 'Mise en œuvre', 'Comment y arriver']
  ];
  for (const [box, title, sub] of bands) {
    const b = A.band(box, title, sub, roles);
    parts.push(b.svg); g.nodes.push({ ...b.rect, kind: 'band' }); g.tabs.push(Object.assign({ kind: 'band' }, b.tab));
  }
  const pos = {
    facteur: [16, 144], objectif: [656, 144], exigence: [1296, 144],
    cap1: [656, 552], cap2: [1936, 552],
    lot1: [16, 960], livrable: [656, 960], plateau2: [1296, 960], ecart: [1936, 960],
    lot2: [16, 1280], plateau1: [1296, 1280]
  };
  const N = {};
  for (const id of Object.keys(pos)) {
    const [cid, kick, title, body] = M4_ELEMENTS[id];
    const c = A.amCard(pos[id][0], pos[id][1], cid, kick, title, body, roles, numbers, id);
    parts.push(c.svg); g.nodes.push({ ...c.rect, kind: 'card', id }); N[id] = { ...c.rect, id };
  }
  const jor = A.junction(1526, 652, 'or', roles, 'jor');
  parts.push(jor.svg); g.nodes.push({ ...jor.rect, kind: 'junction', id: 'jor' }); N.jor = jor.rect;
  const jand = A.junction(566, 1060, 'and', roles, 'jand');
  parts.push(jand.svg); g.nodes.push({ ...jand.rect, kind: 'junction', id: 'jand' }); N.jand = jand.rect;

  m4Link(g, parts, 'm1', N.facteur, 'E', N.objectif, 'W', [], 'influence', '++', null, roles);
  m4Link(g, parts, 'm2', N.exigence, 'W', N.objectif, 'E', [], 'realization', 'réalise', null, roles);
  m4Link(g, parts, 's1', N.cap1, 'E', N.jor, 'W', [], 'realization', null, null, roles);
  m4Link(g, parts, 's2', N.cap2, 'W', N.jor, 'E', [], 'realization', null, null, roles);
  m4Link(g, parts, 's3', N.jor, 'N', N.exigence, 'S', [], 'realization', 'réalise', null, roles);
  m4Link(g, parts, 'i1', N.lot1, 'E', N.jand, 'W', [], 'realization', null, null, roles);
  m4Link(g, parts, 'i2', N.lot2, 'E', N.jand, 'S', [{ axis: 'x', v: 566 }], 'realization', null, null, roles);
  m4Link(g, parts, 'i3', N.jand, 'E', N.livrable, 'W', [], 'realization', null, null, roles);
  m4Link(g, parts, 'i4', N.livrable, 'N', N.cap1, 'S', [], 'realization', 'réalise', null, roles);
  m4Link(g, parts, 'i5', N.livrable, 'E', N.plateau2, 'W', [], 'realization', 'réalise', null, roles);
  m4Link(g, parts, 'i6', N.ecart, 'W', N.plateau2, 'E', [], 'association', null, null, roles);
  m4Link(g, parts, 'i7', N.plateau1, 'N', N.plateau2, 'S', [], 'triggering', 'précède', null, roles);
  // i8 wraps outside both rows: the gap leaves its S port, drops below the
  // states, runs left past them and comes back up into the first state's E port
  m4Link(g, parts, 'i8', N.ecart, 'S', N.plateau1, 'E', [{ axis: 'x', v: 2166 }], 'association', null, null, roles);

  const leg = legend({ x: 2460, y: 0, w: 380, h: 606 }, 'Légende', m4LegendSections(roles), roles, false);
  parts.push(leg.svg); g.nodes.push({ ...leg.rect, kind: 'legend' });
  return { body: '<g data-body="">' + parts.join('') + '</g>', geo: g };
}

function tM4Narrow(roles, numbers) {
  const g = geo();
  let parts = [];
  const c1 = 16, c2 = 652;
  const leg = legend({ x: 452, y: 0, w: 676, h: 348 }, 'Légende', m4LegendSections(roles), roles, true);
  parts.push(leg.svg); g.nodes.push({ ...leg.rect, kind: 'legend' });
  const bands = [
    { y0: 380, h: 680, title: 'Motivation', sub: 'Pourquoi changer', place: [['facteur', c1, 0], ['objectif', c2, 0], ['exigence', c2, 1]] },
    { y0: 1156, h: 360, title: 'Stratégie', sub: 'Ce qu’il faut savoir faire', place: [['cap2', c1, 0], ['cap1', c2, 0]] },
    { y0: 1612, h: 1000, title: 'Mise en œuvre', sub: 'Comment y arriver', place: [['plateau2', c1, 0], ['livrable', c2, 0], ['plateau1', c1, 1], ['lot1', c2, 1], ['ecart', c1, 2], ['lot2', c2, 2]] }
  ];
  const N = {};
  for (const band of bands) {
    const b = A.band({ x: 0, y: band.y0, w: 1128, h: band.h }, band.title, band.sub, roles);
    parts.push(b.svg); g.nodes.push({ ...b.rect, kind: 'band' }); g.tabs.push(Object.assign({ kind: 'band' }, b.tab));
    for (const [id, cx, row] of band.place) {
      const y = band.y0 + 144 + row * 320;
      const [cid, kick, title, body] = M4_ELEMENTS[id];
      const c = A.amCard(cx, y, cid, kick, title, body, roles, numbers, id);
      parts.push(c.svg); g.nodes.push({ ...c.rect, kind: 'card', id }); N[id] = { ...c.rect, id };
    }
  }
  const jor = A.junction(564, 1400, 'or', roles, 'jor');
  parts.push(jor.svg); g.nodes.push({ ...jor.rect, kind: 'junction', id: 'jor' }); N.jor = jor.rect;
  // the AND junction sits between the two columns, level with the lot row
  const jand = A.junction(882, 2016, 'and', roles, 'jand');
  parts.push(jand.svg); g.nodes.push({ ...jand.rect, kind: 'junction', id: 'jand' }); N.jand = jand.rect;

  m4Link(g, parts, 'm1', N.facteur, 'E', N.objectif, 'W', [], 'influence', '++', null, roles);
  m4Link(g, parts, 'm2', N.exigence, 'N', N.objectif, 'S', [], 'realization', 'réalise', null, roles);
  m4Link(g, parts, 's1', N.cap1, 'W', N.jor, 'E', [], 'realization', null, null, roles);
  m4Link(g, parts, 's2', N.cap2, 'E', N.jor, 'W', [], 'realization', null, null, roles);
  m4Link(g, parts, 's3', N.jor, 'N', N.exigence, 'S', [{ axis: 'y', v: 1108 }], 'realization', 'réalise', [1, 2], roles);
  m4Link(g, parts, 'i1', N.lot1, 'N', N.jand, 'S', [], 'realization', null, null, roles);
  m4Link(g, parts, 'i2', N.lot2, 'W', N.jand, 'W', [{ axis: 'x', v: 588 }], 'realization', null, null, roles);
  m4Link(g, parts, 'i3', N.jand, 'N', N.livrable, 'S', [], 'realization', null, null, roles);
  // i4 with pill at y 1564
  {
    const a = portOf(N.livrable, 'N'), b = portOf(N.cap1, 'S');
    const pts = route(a, b, []);
    parts.push(linkSvg(pts, { id: 'i4', fromId: 'livrable', toId: 'cap1', ...REL.realization, under: roles['am.grouping.fill'], roles }, roles));
    g.links.push({ id: 'i4', points: pts, start: REL.realization.start, end: REL.realization.end, from: 'livrable', to: 'cap1' });
    parts.push(pill(g, a.p[0], 1564, 'réalise', 'i4', roles));
  }
  m4Link(g, parts, 'i5', N.livrable, 'W', N.plateau2, 'E', [], 'realization', 'réalise', null, roles);
  m4Link(g, parts, 'i6', N.ecart, 'N', N.plateau1, 'S', [], 'association', null, null, roles);
  m4Link(g, parts, 'i7', N.plateau1, 'N', N.plateau2, 'S', [], 'triggering', 'précède', null, roles);
  // i8 runs out of the gap's E port, right into the free right-hand gutter and
  // back left into the first state's E port
  m4Link(g, parts, 'i8', N.ecart, 'E', N.plateau2, 'E@+60', [{ axis: 'x', v: 540 }], 'association', null, null, roles);
  return { body: '<g data-body="">' + parts.join('') + '</g>', geo: g };
}

function tM2Narrow(roles, numbers) {
  const g = geo();
  let svg = '';
  const c1 = 16, c2 = 652;
  const leg = legend({ x: 452, y: 0, w: 676, h: 300 }, 'Légende', m2LegendRoles(true, roles).sections, roles, true);
  svg += leg.svg; g.nodes.push({ ...leg.rect, kind: 'legend' });
  const bands = [
    { y0: 332, title: 'Métier', sub: 'Qui agit', place: [['agent', c1], ['reserver', c1, 1], ['retirer', c2, 1]] },
    { y0: 1108, title: 'Application', sub: 'Ce qui outille', place: [['service', c1], ['registre', c1, 1], ['journal', c2, 1]] },
    { y0: 1884, title: 'Technologie', sub: 'Ce qui héberge', place: [['hebergement', c1], ['serveur', c1, 1], ['programme', c2, 1]] }
  ];
  const N = {};
  for (const band of bands) {
    const b = A.band({ x: 0, y: band.y0, w: 1128, h: 680 }, band.title, band.sub, roles);
    svg += b.svg; g.nodes.push({ ...b.rect, kind: 'band' }); g.tabs.push(Object.assign({ kind: 'band' }, b.tab));
    for (const [id, cx, row] of band.place) {
      const y = band.y0 + 144 + (row || 0) * 320;
      const [cid, kick, title, body] = M2_ELEMENTS[id];
      const c = A.amCard(cx, y, cid, kick, title, body, roles, numbers, id);
      svg += c.svg; g.nodes.push({ ...c.rect, kind: 'card', id }); N[id] = { ...c.rect, id };
    }
  }
  const routes = [
    ['r1', 'agent', 'S', 'reserver', 'N', 'assignment', 'exécute', null],
    ['r2', 'reserver', 'E', 'retirer', 'W', 'triggering', 'déclenche', null],
    ['r3', 'service', 'N', 'reserver', 'S', 'serving', 'sert', 1060],
    ['r4', 'registre', 'N', 'service', 'S', 'realization', 'réalise', null],
    ['r5', 'registre', 'E', 'journal', 'W', 'accessW', 'écrit', null],
    ['r6', 'hebergement', 'N', 'registre', 'S', 'serving', 'sert', 1836],
    ['r7', 'serveur', 'N', 'hebergement', 'S', 'realization', 'réalise', null],
    ['r8', 'serveur', 'E', 'programme', 'W', 'assignment', 'héberge', null]
  ];
  for (const [id, f, fs, tt, ts, rel, label, pillY] of routes) {
    const a = portOf(N[f], fs, id), b = portOf(N[tt], ts, id);
    const pts = route(a, b, []);
    svg += linkSvg(pts, { id: id, fromId: f, toId: tt, ...REL[rel], under: roles['am.grouping.fill'], roles }, roles);
    g.links.push({ id, points: pts, start: REL[rel].start, end: REL[rel].end, from: f, to: tt });
    if (pillY !== null) svg += pill(g, (a.p[0] + b.p[0]) / 2, pillY, label, id, roles);
    else svg += pillOn(g, pts, label, id, roles, null);
  }
  return { body: '<g data-body="">' + svg + '</g>', geo: g };
}

// ---------------------------------------------------------------------------
// T-M8 — M-11 relation coverage (SPEC §8), 720×1156 scale 1
// ---------------------------------------------------------------------------

const M8_SIZES = {
  'arrow': ' 4.2 × 3.5', 'arrow-open': ' 3.7 × 3.7', 'arrow-open-sm': ' 2.9 × 2.9',
  'arrow-half-open': ' 3.7 × 1.85', 'triangle-hollow': ' 4.3 × 4.3',
  'diamond-filled': ' 4.6 × 2.9', 'diamond-hollow': ' 4.6 × 2.9', 'dot-filled': ' 2.6', 'none': ''
};

const M8_ROWS = [
  ['Composition', 'solid', 'diamond-filled', 'none', ['application-component', 'Composant applicatif', 'Registre'], ['application-component', 'Composant applicatif', 'Réservation'], 'comprend'],
  ['Agrégation', 'solid', 'diamond-hollow', 'none', ['application-component', 'Composant applicatif', 'Registre'], ['application-component', 'Composant applicatif', 'Catalogue'], 'regroupe'],
  ['Affectation', 'solid', 'dot-filled', 'arrow', ['business-actor', 'Acteur métier', 'Bénévole'], ['business-role', 'Rôle métier', 'Agent de prêt'], 'tient'],
  ['Réalisation', 'dashed', 'none', 'triangle-hollow', ['application-component', 'Composant applicatif', 'Registre'], ['application-service', 'Service applicatif', 'Réservation d’outils'], 'réalise'],
  ['Service rendu', 'solid', 'none', 'arrow-open', ['application-service', 'Service applicatif', 'Réservation d’outils'], ['business-process', 'Processus métier', 'Réserver l’outil'], 'sert'],
  ['Accès, mode non précisé', 'dotted', 'none', 'none', ['application-process', 'Processus applicatif', 'Enregistrer le prêt'], ['data-object', 'Objet de données', 'Journal des prêts'], 'accède à'],
  ['Accès en lecture', 'dotted', 'arrow-open-sm', 'none', ['application-process', 'Processus applicatif', 'Enregistrer le prêt'], ['data-object', 'Objet de données', 'Journal des prêts'], 'lit'],
  ['Accès en écriture', 'dotted', 'none', 'arrow-open-sm', ['application-process', 'Processus applicatif', 'Enregistrer le prêt'], ['data-object', 'Objet de données', 'Journal des prêts'], 'écrit'],
  ['Accès en lecture et écriture', 'dotted', 'arrow-open-sm', 'arrow-open-sm', ['application-process', 'Processus applicatif', 'Enregistrer le prêt'], ['data-object', 'Objet de données', 'Journal des prêts'], 'lit et écrit'],
  ['Influence', 'dashed', 'none', 'arrow-open', ['application-component', 'Composant applicatif', 'Registre'], ['grouping', 'Regroupement', 'Atelier de prêt'], '++'],
  ['Déclenchement', 'solid', 'none', 'arrow', ['business-process', 'Processus métier', 'Réserver l’outil'], ['business-process', 'Processus métier', 'Retirer l’outil'], 'déclenche'],
  ['Flux', 'dashed', 'none', 'arrow', ['application-process', 'Processus applicatif', 'Enregistrer le prêt'], ['application-process', 'Processus applicatif', 'Préparer le rappel'], 'transmet'],
  ['Spécialisation', 'solid', 'none', 'triangle-hollow', ['application-component', 'Composant applicatif', 'Registre mobile'], ['application-component', 'Composant applicatif', 'Registre'], 'est une sorte de'],
  ['Association', 'solid', 'none', 'none', ['application-component', 'Composant applicatif', 'Registre'], ['application-component', 'Composant applicatif', 'Catalogue'], 'est lié à'],
  ['Association dirigée', 'solid', 'none', 'arrow-half-open', ['application-component', 'Composant applicatif', 'Registre'], ['application-component', 'Composant applicatif', 'Catalogue'], 'renvoie à']
];

function tM8(roles, numbers) {
  const g = geo();
  g.borderKind = 'stub';
  const { t } = require('./r7.cjs');
  const { esc } = require('./draw.cjs');
  let svg = '';
  M8_ROWS.forEach((row, i) => {
    const [name, line, start, end, src, dst, label] = row;
    const top = 64 + 72 * i;
    const cy = top + 42;
    const rest = line + ', ' + start + M8_SIZES[start] + ', ' + end + M8_SIZES[end];
    svg += '<text x="16" y="' + (top + 12) + '" fill="' + roles.text + '" font-weight="700" font-size="13"' +
      ' letter-spacing="0" data-slot="688" data-caption="' + i + '">' +
      '<tspan>' + esc(name) + ' · </tspan>' +
      '<tspan font-weight="400" font-size="12" fill="' + roles.textSecondary + '">' + esc(rest) + '</tspan></text>';
    const sStub = A.stub(16, top + 18, src[0], src[1], src[2], roles, 'src' + i);
    svg += sStub.svg; g.nodes.push({ ...sStub.rect, kind: 'stub', id: 'src' + i, wave: sStub.wave });
    const tStub = A.stub(472, top + 18, dst[0], dst[1], dst[2], roles, 'dst' + i);
    svg += tStub.svg; g.nodes.push({ ...tStub.rect, kind: 'stub', id: 'dst' + i });
    if (tStub.tab) g.tabs.push(Object.assign({ kind: 'stub' }, tStub.tab));
    const pts = [[248, cy], [472, cy]];
    svg += linkSvg(pts, { id: 'm8-'+i, fromId: 'src'+i, toId: 'dst'+i, dash: line, start, end, under: roles.page, roles }, roles);
    g.links.push({ id: 'm8-' + i, points: pts, start, end, from: 'src' + i, to: 'dst' + i });
    const p = A.compactPill(360, cy, label, roles);
    svg += p.svg; g.pills.push({ cx: p.geom.cx, cy: p.geom.cy, w: p.geom.w, h: p.geom.h, linkId: 'm8-' + i });
  });
  return { body: '<g data-body="">' + svg + '</g>', geo: g };
}

// ---------------------------------------------------------------------------
// T-M9 — M-12 nesting plates (SPEC §9), 720×1286, two panels
// ---------------------------------------------------------------------------

function tM9(roles, numbers) {
  const g = geo();
  const { t } = require('./r7.cjs');
  let svg = '';
  svg += t(16, 66, 'En liens', 13, { weight: 700, color: roles.text, slot: 688 });
  svg += t(120, 66, 'Les quatre relations, toutes dessinées en liens.', 12, { color: roles.textSecondary, slot: 584 });
  let panelA = '';
  const EA = {
    fonction: ['application-function', 'Fonction applicative', ['Inscrire le prêt'], ['Crée la ligne de prêt'], [0, 0]],
    registre: ['application-component', 'Composant applicatif', ['Registre'], ['Tient les prêts de l’atelier'], [0, 320]],
    catalogue: ['application-component', 'Composant applicatif', ['Catalogue des outils'], ['Un article par outil'], [0, 640]],
    module: ['application-component', 'Composant applicatif', ['Module de', 'réservation'], ['Inscrit la réservation'], [660, 160]],
    journal: ['application-component', 'Composant applicatif', ['Journal des prêts'], ['Une ligne par prêt'], [660, 480]]
  };
  const NA = {};
  for (const id of Object.keys(EA)) {
    const [cid, kick, title, body, [x, y]] = EA[id];
    const c = A.amCard(x, y, cid, kick, title, body, roles, numbers, 'A' + id);
    panelA += c.svg; g.nodes.push({ ...c.rect, kind: 'card', id: 'A' + id }); NA[id] = c.rect;
  }
  const linksA = [
    ['A1', 'registre', 'E@-40', 'module', 'W', [{ axis: 'x', v: 560 }], 'composition'],
    ['A2', 'registre', 'E@+40', 'journal', 'W', [{ axis: 'x', v: 560 }], 'composition'],
    ['A3', 'registre', 'N', 'fonction', 'S', [], 'assignment'],
    ['A4', 'registre', 'S', 'catalogue', 'N', [], 'aggregation']
  ];
  for (const [id, f, fs, tt, ts, via, rel] of linksA) {
    const a = portOf(NA[f], fs, id), b = portOf(NA[tt], ts, id);
    const pts = route(a, b, via);
    panelA += linkSvg(pts, { id: id, fromId: 'A' + f, toId: 'A' + tt, ...REL[rel], under: roles.page, roles }, roles);
    g.links.push({ id, points: pts, start: REL[rel].start, end: REL[rel].end, from: 'A' + f, to: 'A' + tt });
  }
  svg += world(12.8, 80, 0.62, panelA);
  svg += t(16, 636, 'Emboîté', 13, { weight: 700, color: roles.text, slot: 688 });
  svg += t(130, 636, 'La composition simple s’emboîte ; les autres relations restent des liens.', 12, { color: roles.textSecondary, slot: 574 });
  let panelB = '';
  // Panel B geometry is registered separately, shifted by the panel delta
  // (ty 650 - ty 80), so the two panels never share a coordinate space.
  const gB = geo();
  const DY = 840; // panel A world height: painted panels are disjoint (A bottom 600.8px < B title 636px)
  const fB = A.amCard(16, 0, 'application-function', 'Fonction applicative', ['Inscrire le prêt'], ['Crée la ligne de prêt'], roles, numbers, 'Bfonction');
  panelB += fB.svg; gB.nodes.push({ ...fB.rect, kind: 'card', id: 'Bfonction' });
  const R = { x: 0, y: 320, w: 492, h: 360 };
  const cont = A.amContainer(R, 'application-component', 'Composant applicatif', 'Registre', 'Tient les prêts de l’atelier', roles, numbers, 'Bregistre');
  panelB += cont.svg; gB.nodes.push({ ...cont.rect, kind: 'container', id: 'Bregistre', members: ['Bmodule'] });
  const mod = A.amCard(16, 464, 'application-component', 'Composant applicatif', ['Module de', 'réservation'], ['Inscrit la réservation'], roles, numbers, 'Bmodule');
  panelB += mod.svg; gB.nodes.push({ ...mod.rect, kind: 'card', id: 'Bmodule' });
  const catB = A.amCard(16, 800, 'application-component', 'Composant applicatif', ['Catalogue des outils'], ['Un article par outil'], roles, numbers, 'Bcatalogue');
  panelB += catB.svg; gB.nodes.push({ ...catB.rect, kind: 'card', id: 'Bcatalogue' });
  const jB = A.amCard(660, 400, 'application-component', 'Composant applicatif', ['Journal des prêts'], ['Une ligne par prêt'], roles, numbers, 'Bjournal');
  panelB += jB.svg; gB.nodes.push({ ...jB.rect, kind: 'card', id: 'Bjournal' });
  const linksB = [
    ['B1', R, 'E', jB.rect, 'W', 'composition'],
    ['B2', R, 'N', fB.rect, 'S', 'assignment'],
    ['B3', R, 'S', catB.rect, 'N', 'aggregation']
  ];
  for (const [id, f, fs, tt, ts, rel] of linksB) {
    const a = portOf(f, fs, id), b = portOf(tt, ts, id);
    const pts = route(a, b, []);
    panelB += linkSvg(pts, { id: id, fromId: 'Bregistre', toId: id === 'B1' ? 'Bjournal' : id === 'B2' ? 'Bfonction' : 'Bcatalogue', ...REL[rel], under: roles.page, roles }, roles);
    gB.links.push({ id, points: pts, start: REL[rel].start, end: REL[rel].end, from: f, to: tt });
  }
  for (const n of gB.nodes) { n.y += DY; g.nodes.push(n); }
  for (const l of gB.links) {
    l.points = l.points.map(p => [p[0], p[1] + DY]);
    g.links.push(l);
  }
  svg += world(12.8, 650, 0.62, panelB);
  return { body: '<g data-body="">' + svg + '</g>', geo: g };
}

// ---------------------------------------------------------------------------
// T-M10 — B-07 BPMN (SPEC §10), 720×492 painted px
// ---------------------------------------------------------------------------

function tM10(roles, numbers) {
  const g = geo();
  // §20 measures the element outline of the family: a BPMN task frame.
  g.borderKind = 'task';
  const { t } = require('./r7.cjs');
  let svg = '';
  const p1 = B.pool({ x: 16, y: 64, w: 688, h: 40 }, 'Emprunteur', roles, 'P1');
  svg += p1.svg; g.nodes.push({ ...p1.rect, kind: 'pool', id: 'P1' });
  const p2 = B.poolHeader({ x: 16, y: 172, w: 688, h: 280 }, 'Atelier de prêt', roles, 'P2');
  svg += p2.svg; g.nodes.push({ ...p2.rect, kind: 'pool', id: 'P2' });
  const l1 = B.lane({ x: 44, y: 172, w: 660, h: 140 }, 'Agent de prêt', roles, 'L1');
  svg += l1.svg; g.nodes.push({ ...l1.rect, kind: 'lane', id: 'L1' });
  const l2 = B.lane({ x: 44, y: 312, w: 660, h: 140 }, 'Registre', roles, 'L2');
  svg += l2.svg; g.nodes.push({ ...l2.rect, kind: 'lane', id: 'L2' });

  const tasks = {
    T1: [190, 242, ['Saisir', 'la demande']],
    T2: [190, 382, ['Vérifier l’outil']],
    T3: [392, 382, ['Réserver', 'l’outil']],
    T4: [392, 242, ['Proposer une', 'autre date']],
    T5: [584, 242, ['Informer', 'l’emprunteur']]
  };
  const N = {};
  for (const id of Object.keys(tasks)) {
    const [cx, cy, lines] = tasks[id];
    const k = B.task(cx, cy, lines, roles, id);
    svg += k.svg; g.nodes.push({ ...k.rect, kind: 'task', id }); N[id] = k.rect;
  }
  const st = B.event('start', 100, 242, 'Début', roles, 'Start');
  svg += st.svg; g.nodes.push({ ...st.rect, kind: 'event', id: 'Start' });
  const en = B.event('end', 674, 242, 'Fin', roles, 'End');
  svg += en.svg; g.nodes.push({ ...en.rect, kind: 'event', id: 'End' });
  const g1 = B.gateway(290, 382, true, roles, 'G1');
  svg += g1.svg; g.nodes.push({ ...g1.rect, kind: 'gateway', id: 'G1' });
  svg += t(290, 424, 'Outil disponible ?', 11, { anchor: 'middle', color: roles.textSecondary, slot: 120 });
  const g2 = B.gateway(490, 242, true, roles, 'G2');
  svg += g2.svg; g.nodes.push({ ...g2.rect, kind: 'gateway', id: 'G2' });

  const seq = [
    ['f1', [[115, 242], [138, 242]]],
    ['f2', [[190, 270], [190, 354]]],
    ['f3', [[242, 382], [272, 382]]],
    ['f4', [[308, 382], [340, 382]]],
    ['f5', [[290, 364], [290, 242], [340, 242]]],
    ['f6', [[444, 382], [490, 382], [490, 260]]],
    ['f7', [[444, 242], [472, 242]]],
    ['f8', [[508, 242], [532, 242]]],
    ['f9', [[636, 242], [659, 242]]]
  ];
  // The sequence flows' endpoints, as the painter records them (§11.14).
  const BPMN_EVENTS = {
    f1: ['Start', 'T1'], f2: ['T1', 'G1'], f3: ['G1', 'T2'], f4: ['T2', 'T3'],
    f5: ['G1', 'T4'], f6: ['T3', 'G2'], f7: ['T4', 'G2'], f8: ['G2', 'T5'], f9: ['T5', 'End']
  };
  const BPMN_MSGS = { g1: ['P1', 'L1'], g2: ['L1', 'P1'] };
  for (const [id, pts] of seq) {
    svg += B.seqFlow(pts, roles, id).svg;
    g.links.push({ id, points: pts, start: 'none', end: 'arrow-bpmn', from: BPMN_EVENTS[id] ? BPMN_EVENTS[id][0] : '', to: BPMN_EVENTS[id] ? BPMN_EVENTS[id][1] : '' });
  }
  svg += t(311, 376, 'oui', 11, { color: roles.textSecondary, slot: 40 });
  svg += t(296, 356, 'non', 11, { color: roles.textSecondary, slot: 40 });
  const msgs = [
    ['g1', [[190, 104], [190, 214]], [190, 138], 'demande de prêt'],
    ['g2', [[584, 214], [584, 104]], [584, 138], 'réponse']
  ];
  for (const [id, pts, [px, py], label] of msgs) {
    svg += B.msgFlow(pts, roles, id).svg;
    g.links.push({ id, points: pts, start: 'msg-circle', end: 'msg-tri', from: BPMN_MSGS[id][0], to: BPMN_MSGS[id][1] });
    const p = A.compactPill(px, py, label, roles);
    svg += p.svg; g.pills.push({ cx: p.geom.cx, cy: p.geom.cy, w: p.geom.w, h: p.geom.h, linkId: id });
  }
  svg += t(16, 474, 'Trait plein : flux de séquence. Tirets : flux de message entre deux bassins.', 11, { color: roles.textSecondary, slot: 688 });
  return { body: '<g data-body="">' + svg + '</g>', geo: g };
}

// ---------------------------------------------------------------------------
// T-M5 — C-04 waterfall (SPEC §11.1), 720×380
// ---------------------------------------------------------------------------

function tM5(roles, numbers) {
  const svg = C.waterfall({
    plot: { x: 56, y: 72, w: 640, h: 228 }, unit: 'outils',
    ticks: [0, 10, 20, 30, 40, 50, 60], pxPerUnit: 3.8,
    bands: [
      { label: 'Stock au 1er', kind: 'total', from: 0, to: 40, valueLabel: '40' },
      { label: 'Achats', kind: 'increase', from: 40, to: 52, valueLabel: '+12' },
      { label: 'Sortis / en prêt', kind: 'decrease', from: 52, to: 34, valueLabel: '−18' },
      { label: 'Retours', kind: 'increase', from: 34, to: 49, valueLabel: '+15' },
      { label: 'Réformés', kind: 'decrease', from: 49, to: 45, valueLabel: '−4' },
      { label: 'Stock au 30', kind: 'total', from: 0, to: 45, valueLabel: '45' }
    ],
    legend: [{ label: 'Hausse', kind: 'increase' }, { label: 'Baisse', kind: 'decrease' }, { label: 'Total', kind: 'total' }]
  }, roles);
  return { body: '<g data-body="">' + svg.svg + '</g>', geo: geo() };
}

// ---------------------------------------------------------------------------
// T-M6 — C-05 sankey (SPEC §11.2), 720×380
// ---------------------------------------------------------------------------

function tM6(roles, numbers) {
  const data = {
    nodes: [
      { id: 'guichet', col: 1, value: 70, y0: 76, order: 1, label: 'Au guichet · 70' },
      { id: 'enligne', col: 1, value: 50, y0: 232, order: 2, label: 'En ligne · 50' },
      { id: 'reservees', col: 2, value: 96, y0: 76, order: 3, label: 'Réservées · 96' },
      { id: 'refusees', col: 2, value: 24, y0: 284, order: 4, label: 'Refusées · 24' },
      { id: 'retirees', col: 3, value: 84, y0: 76, order: 5, label: 'Retirées · 84' },
      { id: 'annulees', col: 3, value: 12, y0: 260, order: 6, label: 'Annulées · 12' }
    ],
    // SPEC §11.2 band table (F-25): value, and the y range at each end.
    links: [
      { from: 'guichet', to: 'reservees', value: 58, fromY: [76, 192], toY: [76, 192] },
      { from: 'guichet', to: 'refusees', value: 12, fromY: [192, 216], toY: [284, 308] },
      { from: 'enligne', to: 'reservees', value: 38, fromY: [232, 308], toY: [192, 268] },
      { from: 'enligne', to: 'refusees', value: 12, fromY: [308, 332], toY: [308, 332] },
      { from: 'reservees', to: 'retirees', value: 84, fromY: [76, 244], toY: [76, 244] },
      { from: 'reservees', to: 'annulees', value: 12, fromY: [244, 268], toY: [260, 284] }
    ]
  };
  const svg = C.sankey(data, roles);
  // The band table travels in the registry so check 17 can compare each node's
  // thickness with the SPEC §11.2 ranges it was drawn from.
  const g = geo();
  g.sankey = data;
  return { body: '<g data-body="">' + svg.svg + '</g>', geo: g, sankey: data };
}

// ---------------------------------------------------------------------------
// Plate registry (RECIPE §4 frames + SPEC §1 inventory)
// ---------------------------------------------------------------------------

const PLATES = [
  { file: 'a01-large-statuts', fn: tM1, dark: false, family: 'A-01', target: 'T-M1', theme: 'light', w: 1440, h: 810, scale: 0.62, frame: 'wide', tx: 20.64, ty: 65.26, heading: 'Architecture — atelier de prêt' },
  { file: 'a01-large-statuts-sombre', fn: tM1, dark: true, family: 'A-01', target: 'T-M1', theme: 'dark', w: 1440, h: 810, scale: 0.62, frame: 'wide', tx: 20.64, ty: 65.26, heading: 'Architecture — atelier de prêt' },
  { file: 'archimate-couches', fn: tM2Wide, dark: false, family: 'M-08', target: 'T-M2', theme: 'light', w: 1440, h: 810, scale: 0.62, frame: 'wide', tx: 20.64, ty: 68.36, heading: 'ArchiMate — qui sert qui' },
  { file: 'archimate-couches-sombre', fn: tM2Wide, dark: true, family: 'M-08', target: 'T-M2', theme: 'dark', w: 1440, h: 810, scale: 0.62, frame: 'wide', tx: 20.64, ty: 68.36, heading: 'ArchiMate — qui sert qui' },
  { file: 'archimate-couches-etroit', fn: tM2Narrow, dark: false, family: 'M-08', target: 'T-M2', theme: 'light', w: 372, h: 860, scale: 0.315, frame: 'narrow', tx: 8.34, ty: 44, heading: 'ArchiMate — qui sert qui' },
  { file: 'archimate-exposition', fn: tM3Wide, dark: false, family: 'M-09', target: 'T-M3', theme: 'light', w: 1440, h: 810, scale: 0.62, frame: 'wide', tx: 20.64, ty: 113, heading: 'ArchiMate — ce qui est exposé, à qui' },
  { file: 'archimate-exposition-sombre', fn: tM3Wide, dark: true, family: 'M-09', target: 'T-M3', theme: 'dark', w: 1440, h: 810, scale: 0.62, frame: 'wide', tx: 20.64, ty: 113, heading: 'ArchiMate — ce qui est exposé, à qui' },
  { file: 'archimate-exposition-etroit', fn: tM3Narrow, dark: false, family: 'M-09', target: 'T-M3', theme: 'light', w: 372, h: 598, scale: 0.315, frame: 'narrow', tx: 8.34, ty: 44, heading: 'ArchiMate — ce qui est exposé, à qui' },
  { file: 'archimate-trajectoire', fn: tM4Wide, dark: false, family: 'M-10', target: 'T-M4', theme: 'light', w: 1440, h: 810, scale: 0.5, frame: 'wide', tx: 10, ty: 49, heading: 'ArchiMate — de la motivation à la migration' },
  { file: 'archimate-trajectoire-sombre', fn: tM4Wide, dark: true, family: 'M-10', target: 'T-M4', theme: 'dark', w: 1440, h: 810, scale: 0.5, frame: 'wide', tx: 10, ty: 49, heading: 'ArchiMate — de la motivation à la migration' },
  { file: 'archimate-trajectoire-etroit', fn: tM4Narrow, dark: false, family: 'M-10', target: 'T-M4', theme: 'light', w: 372, h: 875, scale: 0.315, frame: 'narrow', tx: 8.34, ty: 44, heading: 'ArchiMate — de la motivation à la migration' },
  { file: 'archimate-relations', fn: tM8, dark: false, family: 'M-11', target: 'T-M8', theme: 'light', w: 720, h: 1156, scale: 1, frame: '720', heading: 'ArchiMate — les relations' },
  { file: 'archimate-relations-sombre', fn: tM8, dark: true, family: 'M-11', target: 'T-M8', theme: 'dark', w: 720, h: 1156, scale: 1, frame: '720', heading: 'ArchiMate — les relations' },
  { file: 'archimate-imbrication', fn: tM9, dark: false, family: 'M-12', target: 'T-M9', theme: 'light', w: 720, h: 1286, scale: 0.62, frame: '720', heading: 'ArchiMate — emboîtement' },
  { file: 'archimate-imbrication-sombre', fn: tM9, dark: true, family: 'M-12', target: 'T-M9', theme: 'dark', w: 720, h: 1286, scale: 0.62, frame: '720', heading: 'ArchiMate — emboîtement' },
  { file: 'bpmn-complet', fn: tM10, dark: false, family: 'B-07', target: 'T-M10', theme: 'light', w: 720, h: 492, scale: 1, frame: '720', heading: 'BPMN — demande de prêt' },
  { file: 'bpmn-complet-sombre', fn: tM10, dark: true, family: 'B-07', target: 'T-M10', theme: 'dark', w: 720, h: 492, scale: 1, frame: '720', heading: 'BPMN — demande de prêt' },
  { file: 'cascade-valeurs', fn: tM5, dark: false, family: 'C-04', target: 'T-M5', theme: 'light', w: 720, h: 380, scale: 1, frame: '720', heading: 'Outils disponibles, du 1er au 30' },
  { file: 'sankey', fn: tM6, dark: false, family: 'C-05', target: 'T-M6', theme: 'light', w: 720, h: 380, scale: 1, frame: '720', heading: 'Demandes de prêt du mois : 120' }
];

// Plates stopped by a SPEC contradiction (RECIPE §13: report the measured
// value, do not choose). The builder renders nothing for them and the report
// carries the measurement; `blocked` is never a silent skip.
// SPEC §7.2 (revised by F-16) gives the wide T-M4 legend 380 × 606, which holds
// its nine entries: the two plates stopped in round 3 are rendered again.
const BLOCKED = {};

module.exports = { PLATES, BLOCKED };
