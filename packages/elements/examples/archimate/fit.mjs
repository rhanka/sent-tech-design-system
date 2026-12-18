// Runs in the comparison reader. The fit view and the reading view share
// one SVG. At fit, reflow the name around the same card centre, without
// moving the geometry, changing the routes or altering the phone export.
export function fitCardText(svg) {
  // Use the actual fitted scale. Below the densest sheet's supported
  // scale the reader offers horizontal scrolling at reading size.
  const scale = Math.max(.37, svg.getScreenCTM().a);
  const name = Math.max(26, 17.6 / scale);
  const type = Math.max(18, 12.1 / scale);
  const measure = document.createElement("canvas").getContext("2d");
  const fitLine = (line, size, room) => {
    line.setAttribute("font-size", size);
    const length = line.getComputedTextLength();
    if (length > room) {
      line.setAttribute("textLength", room);
      line.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
  };
  if (type === 18 && name === 26) return;
  for (const frame of svg.querySelectorAll('[data-archimate-nested="true"]')) {
    const kicker = frame.querySelector('[data-archimate-role="kicker"]');
    const title = frame.querySelector('[data-archimate-role="title"]');
    kicker.setAttribute("font-size", type);
    title.setAttribute("font-size", name);
    kicker.setAttribute("y", 17 + type * .35);
    title.setAttribute("y", 49 + name * .35);
    if (scale < .5) {
      // One line for a tall stream heading. The name remains centred
      // while the type sits just before it, clear of the first stage.
      const edge = title.getBBox().x - 24;
      kicker.setAttribute("text-anchor", "end");
      kicker.setAttribute("x", edge);
      title.setAttribute("y", 36 + name * .35);
      kicker.setAttribute("y", 36 + type * .35);
    }
  }
  for (const card of svg.querySelectorAll("[data-archimate-card]")) {
    const kicker = [...card.querySelectorAll('[data-archimate-role="kicker"]')];
    const title = [...card.querySelectorAll('[data-archimate-role="title"]')];
    const icon = card.querySelector("[data-archimate-icon]");
    if (!icon || !title.length || !kicker.length) continue;
    const shape = card.dataset.archimateShape;
    const inset = shape === "chevron" ? 32 : 10;
    const [width, height] = card.dataset.archimateCard.split("x").map(Number);
    const room = width - 2 * inset;
    const header = kicker[0];
    header.textContent = kicker.map(t => t.textContent).join(" ");
    for (const extra of kicker.slice(1)) extra.remove();
    if (scale < .5) header.textContent = header.textContent[0] + header.textContent.slice(1).toLowerCase();
    const iconSize = Math.min(36, type * 28 / 18);
    const x = Number(icon.dataset.archimateIconX) + 28 - iconSize;
    icon.dataset.archimateIconX = x;
    icon.dataset.archimateIconY = 22 - iconSize / 2;
    icon.setAttribute("transform", "translate(" + x + " " + (22-iconSize/2) + ") scale(" + iconSize/16 + ")");
    const right = shape === "rect-split-band" ? 124 : x - 6;
    fitLine(header, type, right - inset);
    header.setAttribute("x", Math.min(Number(header.getAttribute("x")), right - header.getComputedTextLength() / 2));
    header.setAttribute("y", 22 + type * .35);

    const words = title.map(t => t.textContent).join(" ").split(" ");
    measure.font = "650 " + name + "px " + getComputedStyle(title[0]).fontFamily;
    const length = text => measure.measureText(text).width;
    let lines = [words.join(" ")];
    if (words.length > 1 && length(lines[0]) > room) {
      const wraps = words.slice(1).map((_, i) => [words.slice(0, i+1).join(" "), words.slice(i+1).join(" ")]);
      const longest = pair => Math.max(...pair.map(length));
      lines = wraps.sort((a,b) => longest(a) - longest(b))[0];
    }
    const leading = name * 1.04;
    const middle = height / 2;
    for (const extra of title.slice(lines.length)) extra.remove();
    lines.forEach((text, i) => {
      const line = title[i] || title[0].parentNode.appendChild(title[0].cloneNode(false));
      line.textContent = text;
      line.removeAttribute("textLength");
      line.setAttribute("y", middle + name * .35 + (i - (lines.length - 1) / 2) * leading);
      fitLine(line, name, room);
    });
  }
}
