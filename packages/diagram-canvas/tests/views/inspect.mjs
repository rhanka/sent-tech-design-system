export function inspect() {
  const EPS = 1.5;
  const inter = (a, b) => ({ w: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), h: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) });
  const inside = (box, p) => {
    const { x, y, width: w, height: h } = box.rect, dx = Math.abs(p.x - x - w / 2), dy = Math.abs(p.y - y - h / 2);
    if (box.outline === "ellipse") return (dx / (w / 2 - 3)) ** 2 + (dy / (h / 2 - 3)) ** 2 < 1;
    if (box.outline === "diamond") return dx / (w / 2) + dy / (h / 2) < 0.94;
    return dx < w / 2 - 2 && dy < h / 2 - 2;
  };
  const walk = (points, visit) => { for (let i = 1; i < points.length; i += 1) { const a = points[i - 1], b = points[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4)); for (let k = 0; k <= n; k += 1) if (visit({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }) === true) return true; } return false; };
  const away = (points, p) => { let best = Infinity; for (let i = 1; i < points.length; i += 1) { const a = points[i - 1], b = points[i], l = (b.x - a.x) ** 2 + (b.y - a.y) ** 2, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l)) : 0; best = Math.min(best, Math.hypot(a.x + t * (b.x - a.x) - p.x, a.y + t * (b.y - a.y) - p.y)); } return best; };
  const BAND = new Set(["lane", "pool"]);
  globalThis.INSPECT = {
    geometry(facts, markup, mode) {
      const faults = [], { boxes, links } = facts, byId = new Map(boxes.map((box) => [box.id, box]));
      if (/NaN|undefined|Infinity/.test(markup)) faults.push("valeur non numérique dans le dessin");
      if (new DOMParser().parseFromString(markup, "image/svg+xml").querySelector("parsererror")) faults.push("SVG invalide");
      if (boxes.length < (boxes.some((box) => box.folded) ? 1 : 2)) faults.push("dessin vide");
      for (const box of boxes) if (!(box.rect.width > 0 && box.rect.height > 0)) faults.push(`boîte sans taille : ${box.id}`);
      const related = (a, b) => a.parents.includes(b.id) || b.parents.includes(a.id) || a.hung === b.id || b.hung === a.id;
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
        if (related(a, b)) return;
        const { w, h } = inter(a.rect, b.rect);
        if (w <= EPS || h <= EPS) return;
        if ((a.type === "event-boundary") !== (b.type === "event-boundary") && !(a.container || b.container)) return;
        faults.push(`boîtes superposées : ${a.id} et ${b.id}`);
      }));
      for (const link of links) {
        const ends = [link.from, link.to].map((id) => byId.get(id)), own = new Set([link.from, link.to, ...ends.flatMap((end) => end?.parents ?? [])]);
        for (const box of boxes) {
          // A lane or a pool may be passed over; a folded one hides the line that passes behind it.
          if (own.has(box.id) || ((box.container || box.strip) && BAND.has(box.type))) continue;
          if (walk(link.points, (p) => inside(box, p))) faults.push(`${link.id} traverse ${box.id}`);
        }
        const near = ends.map((end, i) => { if (!end || BAND.has(end.type)) return 0; const p = i === 0 ? link.points[0] : link.points.at(-1), { x, y, width: w, height: h } = end.rect; if (facts.lifelines && p.y > y + h && Math.abs(p.x - x - w / 2) < 12) return 0; return Math.max(x - p.x, p.x - x - w, y - p.y, p.y - y - h, 0); });
        if (Math.max(...near) > 6 && !link.joined) faults.push(`${link.id} n'atteint pas sa boîte (${Math.round(Math.max(...near))})`);
        if (!link.label) continue;
        const { box, lines, text } = link.label, centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        if (mode === "bpmn") {
          for (const other of boxes.filter(b => b.container)) {
            const r = other.rect, { w, h } = inter(box, r);
            if (w > -1 && h > -1 && (box.x < r.x + 1 || box.y < r.y + 1 || box.x + box.width > r.x + r.width - 1 || box.y + box.height > r.y + r.height - 1))
              faults.push(`libellé de ${link.id} sur le cadre de ${other.id}`);
          }
          for (const title of facts.texts) {
            const { w, h } = inter(box, title.box);
            if (w > 0 && h > 0) faults.push(`libellé de ${link.id} sur le nom de ${title.id}`);
          }
        }
        if (away(link.points, centre) > 3) faults.push(`libellé hors de sa ligne : ${link.id} (${Math.round(away(link.points, centre))})`);
        if (text === undefined) { faults.push(`libellé sans texte : ${link.id}`); continue; }
        const words = text.split(/\s+/).filter(Boolean), drawn = lines.join(" ").split(/\s+/).filter(Boolean);
        if (words.join(" ") !== drawn.join(" ")) faults.push(`libellé coupé : « ${text} » dessiné « ${drawn.join(" ")} »`);
        for (const other of boxes) { if (other.container) continue; const { w, h } = inter(box, other.rect); if (w > EPS && h > EPS) faults.push(`libellé de ${link.id} sur ${other.id}`); }
        for (const other of links) { if (other === link || !other.label || other.id < link.id) continue; const { w, h } = inter(box, other.label.box); if (w > EPS && h > EPS) faults.push(`libellés superposés : ${link.id} et ${other.id}`); }
        for (const other of links) { if (other === link || other.id === link.id) continue; const shared = other.from === link.from || other.to === link.to || other.from === link.to || other.to === link.from; const r = { x: box.x + 2, y: box.y + 2, width: box.width - 4, height: box.height - 4 }; if (!shared && walk(other.points, (p) => p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height)) faults.push(`${other.id} passe sous le libellé de ${link.id}`); }
      }
      for (const { owner, rect } of facts.headings) {
        const text = { x: rect.x + 2, y: rect.y + 3, width: rect.width - 4, height: rect.height - 8 };
        for (const box of boxes) { if (box.container || box.id === owner) continue; const { w, h } = inter(text, box.rect); if (w > EPS && h > EPS) faults.push(`texte de ${owner} couvert par ${box.id}`); }
        for (const link of links) {
          if (link.label) { const { w, h } = inter(text, link.label.box); if (w > EPS && h > EPS) faults.push(`libellé de ${link.id} sur le titre de ${owner}`); }
          if (walk(link.points, (p) => p.x > text.x && p.x < text.x + text.width && p.y > text.y && p.y < text.y + text.height)) faults.push(`${link.id} passe sur le titre de ${owner}`);
        }
      }
      for (const { id, box } of facts.texts) for (const other of boxes) { if (other.container || other.id === id) continue; const { w, h } = inter(box, other.rect); if (w > 3 && h > 3) faults.push(`titre de ${id} sur ${other.id}`); }
      return faults;
    },
    /** Text inside its card; a toggle on every container and nowhere else. */
    drawing(root, facts, toggles) {
      const faults = [], svg = root.querySelector("svg");
      if (!svg) return ["pas de dessin"];
      const shown = svg.getBoundingClientRect();
      if (shown.width < 40 || shown.height < 20) faults.push(`dessin trop petit : ${Math.round(shown.width)} × ${Math.round(shown.height)}`);
      const byId = new Map(facts.boxes.map((box) => [box.id, box]));
      const unit = svg.viewBox.baseVal.width / shown.width;
      const painted = el => {
        const r = el.getBoundingClientRect(), style = getComputedStyle(el);
        const pad = style.stroke === "none" ? 0 : parseFloat(style.strokeWidth) / (2 * unit);
        return { x: r.left - pad, y: r.top - pad, width: r.width + 2 * pad, height: r.height + 2 * pad };
      };
      const heads = [...svg.querySelectorAll("[data-head] :is([data-crow], path, polygon, polyline, circle)")]
        .filter(element => !element.parentElement.closest("[data-crow]")).map(element => ({
        id: element.closest("[data-head]").dataset.head, box: painted(element),
      }));
      for (const [index, a] of heads.entries()) for (const b of heads.slice(index + 1)) {
        const { w, h } = inter(a.box, b.box);
        if (w * unit > .5 && h * unit > .5) faults.push(`overlapping markers: ${a.id}, ${b.id}`);
      }
      for (const label of svg.querySelectorAll("[data-label]")) {
        const box = painted(label.querySelector("rect"));
        if (box.x < shown.x || box.y < shown.y || box.x + box.width > shown.right || box.y + box.height > shown.bottom)
          faults.push("libellé hors du dessin : " + label.dataset.label);
        for (const { box: head } of heads) {
          const { w, h } = inter(box, head);
          if (Math.hypot(Math.min(0, w), Math.min(0, h)) * unit < 11.99)
            faults.push("libellé à moins de 12 unités d’une flèche : " + label.dataset.label);
        }
      }
      for (const card of svg.querySelectorAll("[data-card]")) {
        const box = byId.get(card.getAttribute("data-card"));
        if (!box) continue;
        const has = card.querySelector("[data-toggle]") !== null;
        if (has !== toggles.includes(box.id)) faults.push(has ? `pli sur une carte sans enfant : ${box.id}` : `conteneur sans pli : ${box.id}`);
        const frame = { x: shown.x + (box.rect.x - svg.viewBox.baseVal.x) / unit, y: shown.y + (box.rect.y - svg.viewBox.baseVal.y) / unit, width: box.rect.width / unit, height: box.rect.height / unit };
        const lines = [...card.querySelectorAll("text")].filter((text) => !text.closest("[data-toggle]") && text.closest("[data-card]") === card).map((text) => ({ text: text.textContent, turned: /rotate/.test(text.getAttribute("transform") ?? ""), r: text.getBoundingClientRect() })).filter(({ r }) => r.width > 0);
        for (const { text } of lines) if (/(…|\.\.\.)$/.test(text)) faults.push(`texte coupé : ${box.id} « ${text} »`);
        // No text of a card on its own icon or on its own fold sign. The box of a text is higher than its letters.
        const signs = [...card.querySelectorAll("[data-toggle], [data-icon]")].filter((item) => item.closest("[data-card]") === card).map((item) => {
          const r = (item.querySelector("rect") ?? item).getBoundingClientRect(), plain = item.hasAttribute("data-toggle") && item.querySelector("rect")?.getAttribute("stroke") !== "currentColor" ? r.width * 0.28 : 0;
          return { avatar: item.dataset.icon === "avatar", what: item.hasAttribute("data-toggle") ? "son signe de repli" : "son icône", x: r.x + plain, y: r.y + plain, right: r.right - plain, bottom: r.bottom - plain };
        });
        for (const { text, turned, r } of lines) for (const sign of signs) {
          if (sign.avatar) continue;
          const dx = turned ? r.width * 0.2 : 0, dy = turned ? 0 : r.height * 0.2;
          const w = Math.min(r.right - dx, sign.right) - Math.max(r.x + dx, sign.x), h = Math.min(r.bottom - dy, sign.bottom) - Math.max(r.y + dy, sign.y);
          if (w * unit > -3 && h * unit > -3) faults.push(`« ${text} » touche ${sign.what} : ${box.id}`);
        }
        lines.forEach((a, i) => lines.slice(i + 1).forEach((b) => { const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.x, b.r.x), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.y, b.r.y); if (w > 0 && h > 0 && Math.min(a.r.height, b.r.height) > 5 && w * h > 0.55 * Math.min(a.r.width * a.r.height, b.r.width * b.r.height)) faults.push(`textes superposés dans ${box.id} : « ${a.text} » et « ${b.text} »`); }));
        for (const text of card.querySelectorAll("text")) { if (text.closest("[data-toggle]")) continue; const r = text.getBoundingClientRect(), slack = 4 / unit + 0.6; if (r.width && (r.x < frame.x - slack || r.right > frame.x + frame.width + slack || r.y < frame.y - slack - 2 || r.bottom > frame.y + frame.height + slack + 2)) faults.push(`texte hors de sa carte : ${box.id} « ${text.textContent} »`); }
      }
      return faults;
    },
    /** Check actual glyph ink, including rules painted inside a card shell. */
    ink(root, facts) {
      const faults = [];
      const svg = root.querySelector("svg");
      if (!svg) return faults;
      const scale = svg.getScreenCTM().a;
      const frameById = new Map(facts?.boxes.map(box => [box.id, box.rect]));
      const canvas = document.createElement("canvas").getContext("2d");
      const ink = node => {
        const style = getComputedStyle(node);
        canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        canvas.textAlign = style.textAnchor === "middle" ? "center" : style.textAnchor === "end" ? "right" : "left";
        const text = style.textTransform === "uppercase" ? node.textContent.toUpperCase() : node.textContent;
        const metric = canvas.measureText(text);
        const x = +node.getAttribute("x"), y = +node.getAttribute("y"), matrix = node.getScreenCTM();
        const corners = [-metric.actualBoundingBoxLeft, metric.actualBoundingBoxRight].flatMap(dx =>
          [-metric.actualBoundingBoxAscent, metric.actualBoundingBoxDescent].map(dy => new DOMPoint(x + dx, y + dy).matrixTransform(matrix)));
        return { left: Math.min(...corners.map(p => p.x)), right: Math.max(...corners.map(p => p.x)),
          top: Math.min(...corners.map(p => p.y)), bottom: Math.max(...corners.map(p => p.y)) };
      };
      const through = (line, bounds) => {
        const matrix = line.getScreenCTM(), length = line.getTotalLength();
        for (let d = 0; d <= length; d += 2) {
          const { x, y } = line.getPointAtLength(d).matrixTransform(matrix);
          if (x > bounds.left + scale && x < bounds.right - scale && y > bounds.top + scale && y < bounds.bottom - scale) return true;
        }
        return false;
      };
      for (const card of svg.querySelectorAll("[data-card]")) {
        const parts = card.querySelector("[data-erd-card]") ?? card.querySelector(":scope > svg") ?? card;
        const borders = Array.from(parts.querySelectorAll(":scope > line, :scope > path, :scope > g:not([data-toggle], [data-icon]) > path"))
          .filter(line => getComputedStyle(line).stroke !== "none");
        const face = Array.from(parts.children).find(node => /^(rect|ellipse|path|polygon|circle)$/.test(node.localName));
        const frame = frameById.get(card.dataset.card);
        const matrix = svg.getScreenCTM();
        const start = frame && new DOMPoint(frame.x, frame.y).matrixTransform(matrix);
        const end = frame && new DOMPoint(frame.x + frame.width, frame.y + frame.height).matrixTransform(matrix);
        const box = start && end ? { left: start.x, top: start.y, right: end.x, bottom: end.y } : face?.getBoundingClientRect();
        for (const text of parts.querySelectorAll('text[data-slot], text[data-erd-name], text[data-erd-title]')) {
          if (!text.textContent.trim()) continue;
          const bounds = ink(text);
          if (borders.some(line => through(line, bounds))) faults.push(`line through ${card.dataset.card}: ${text.textContent}`);
          if (box && !card.hasAttribute("data-container") && !card.hasAttribute("data-hung")) {
            const padding = Math.min(bounds.left - box.left, box.right - bounds.right, bounds.top - box.top, box.bottom - bounds.bottom) / scale;
            if (padding < 3) faults.push(`edge padding ${padding.toFixed(1)} in ${card.dataset.card}: ${text.textContent}`);
          }
        }
      }
      return faults;
    },
  };
}
