const divider = /^:?-{3,}:?$/
const cells = line => line.trim().slice(1, -1).split("|").map(cell => cell.trim())
const isRow = line => /^\s*\|.*\|\s*$/.test(line ?? "")

// A table uses pipe-delimited rows and a Markdown divider. Leave incomplete
// tables in the text so the original paragraph and list rules still apply.
export function textSections(source) {
  const lines = (source ?? "").split(/\r\n|\r|\n/)
  const sections = []
  let start = 0
  const flushText = end => {
    if (end > start) sections.push({ text: lines.slice(start, end).join("\n") })
  }
  for (let index = 0; index < lines.length; index++) {
    const heading = /^(#{1,6}) +(\S.*)$/.exec(lines[index])
    if (heading) {
      flushText(index)
      sections.push({ heading: heading[2], level: Math.min(6, heading[1].length + 1) })
      start = index + 1
      continue
    }
    if (!isRow(lines[index]) || !isRow(lines[index + 1])) continue
    const headings = cells(lines[index])
    const rules = cells(lines[index + 1])
    if (headings.length !== rules.length || !rules.every(rule => divider.test(rule))) continue
    flushText(index)
    const rows = []
    index += 2
    while (isRow(lines[index])) {
      const row = cells(lines[index])
      if (row.length !== headings.length) break
      rows.push(row)
      index++
    }
    sections.push({ headings, rows })
    start = index
    index--
  }
  flushText(lines.length)
  return sections
}
