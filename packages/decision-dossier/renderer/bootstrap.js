// Let Chromium/WebKit present the static page before decoding and parsing gestures.
requestAnimationFrame(() => requestAnimationFrame(async () => {
  const packed = document.getElementById("dossier-interactions").textContent
  const bytes = Uint8Array.from(atob(packed), character => character.charCodeAt(0))
  const decoded = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
  const [code] = await Promise.all([new Response(decoded).text(), document.fonts.ready])
  const script = document.createElement("script")
  script.textContent = code
  document.body.append(script)
  script.remove()
}))
