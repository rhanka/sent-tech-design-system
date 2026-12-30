#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { pageLimit } from "./page.mjs";

const usage = "Use decision-dossier check INPUT, build INPUT OUTPUT, or verify PAGE. Use - for stdin or stdout. Check and build accept --images DIR. Build also accepts --locale, --color-scheme, --theme and --read-only.";

function diagnostic(code, message, path = "", blockId = "root") {
  return { ok: false, refusals: [{ code, path, message, severity: "error", source: "host", detail: { blockId } }], warnings: [] };
}

function publish(result, exitCode) {
  for (const entry of [...result.refusals, ...result.warnings]) {
    const block = JSON.stringify(entry.detail?.blockId ?? "root");
    console.error(`Block ${block}, field ${JSON.stringify(entry.path)}. ${entry.message}`);
  }
  console.log(JSON.stringify(result));
  process.exitCode = exitCode;
}

async function read(file, limit) {
  if (file !== "-" && !(await stat(file)).isFile()) throw new Error("Use a regular file or - for stdin.");
  const stream = file === "-" ? process.stdin : createReadStream(file);
  let length = 0;
  const chunks = [];
  for await (const chunk of stream) {
    length += chunk.length;
    if (length > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

async function save(file, html) {
  const temporary = `${file}.${randomUUID()}.part`;
  try {
    await writeFile(temporary, html, { flag: "wx" });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      locale: { type: "string" },
      "color-scheme": { type: "string" },
      theme: { type: "string" },
      "read-only": { type: "boolean" },
      images: { type: "string" },
    },
  });
  const [command, input, output] = positionals;
  const isBuild = command === "build";
  const { images, ...displayOptions } = values;
  if (!["check", "build", "verify"].includes(command) ||
      positionals.length !== (isBuild ? 3 : 2) || (!isBuild && Object.keys(displayOptions).length) ||
      (command === "verify" && images !== undefined)) {
    return publish(diagnostic("wrong-use", usage), 2);
  }
  if (command === "verify") {
    const { verify } = await import("./verify.mjs");
    const bytes = await read(input, pageLimit);
    const result = bytes === null
      ? diagnostic("page-too-large", `Use a page up to ${pageLimit} bytes.`, "", "page")
      : verify(bytes);
    return publish(result, result.ok ? 0 : 1);
  }
  const { envelopeLimit } = await import("./check.mjs");
  // Allow formatting around the JSON within a bounded input stream.
  const inputLimit = 2 * envelopeLimit;
  const bytes = await read(input, inputLimit);
  if (bytes === null) {
    return publish(diagnostic("payload-too-large", `Use a JSON input up to ${inputLimit} UTF-8 bytes, including formatting.`), 1);
  }
  let envelope;
  try {
    envelope = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return publish(diagnostic("invalid-json", "Provide one valid UTF-8 JSON envelope."), 1);
  }
  if (Buffer.byteLength(JSON.stringify(envelope)) > envelopeLimit) {
    return publish(diagnostic("payload-too-large", `Reduce the JSON to at most ${envelopeLimit} UTF-8 bytes before embedding images.`), 1);
  }
  const { check, buildResult } = await import("./index.mjs");
  const imageBaseDir = images ?? (input === "-" ? undefined : dirname(input));
  if (!isBuild) {
    const result = await check(envelope, { imageBaseDir });
    return publish(result, result.ok ? 0 : 1);
  }
  const options = Object.fromEntries(Object.entries(displayOptions).map(([key, value]) =>
    [{ "color-scheme": "colorScheme", "read-only": "readOnly" }[key] ?? key, value]));
  const { html, warnings } = await buildResult(envelope, { ...options, imageBaseDir });
  const result = { ok: true, refusals: [], warnings };
  if (output === "-") {
    for (const entry of warnings) console.error(`Block ${JSON.stringify(entry.detail.blockId)}, field ${JSON.stringify(entry.path)}. ${entry.message}`);
    process.stdout.write(html);
  } else {
    await save(output, html);
    publish(result, 0);
  }
}

try {
  await main();
} catch (error) {
  if (error.name === "DossierError") publish(error.result, 1);
  else publish(diagnostic(error.code?.startsWith("ERR_PARSE_ARGS") || error instanceof TypeError ? "wrong-use" : "io-error",
    error.code?.startsWith("ERR_PARSE_ARGS") ? usage : `${error.message} Check the arguments and file access.`), 2);
}
