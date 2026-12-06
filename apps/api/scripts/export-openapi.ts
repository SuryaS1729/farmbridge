// Writes the API's OpenAPI document to apps/api/openapi.json.
// Run after changing a route: pnpm --filter api openapi
// The file is committed, so contract changes show up in diffs and clients
// generate their code from it.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import app from "../src/index";
import { buildOpenApiDocument } from "../src/openapi/document";

// A path string, not new URL(): the Workers and Node URL types clash here.
const outputPath = join(dirname(fileURLToPath(import.meta.url)), "..", "openapi.json");
writeFileSync(outputPath, `${JSON.stringify(buildOpenApiDocument(app), null, 2)}\n`);
console.info(`Wrote ${outputPath}`);
