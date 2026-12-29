// Serve only the local, pre-rendered examples and their lazy chunks.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { pathToFileURL } from "node:url";

export function serve(out, port = 0) {
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
  const server = createServer(async (request, response) => {
    const path = request.url.split("?")[0];
    if (path === "/") return response.writeHead(302, { location: "/svelte/atlas-fr.html" }).end();
    if (!/^\/(svelte|react|preact|vue|angular)\/[a-zA-Z0-9_-]+\.(html|css|js|woff2)$/.test(path)) return response.writeHead(404).end();
    try {
      const bytes = await readFile(resolve(out, path.slice(1)));
      response.writeHead(200, { "Content-Type": types[extname(path)], "Cache-Control": "no-store" }).end(bytes);
    } catch { response.writeHead(404).end(); }
  });
  return new Promise((accept, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => accept({ server, url: "http://127.0.0.1:" + server.address().port }));
  });
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log((await serve(process.argv[2], Number(process.argv[3] ?? 0))).url);
}
