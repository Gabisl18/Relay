// Shows the phone apps' pages in a browser on this computer, for the tests. Inside the app, Capacitor does this.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const ROOT = join(import.meta.dirname, "..", ".next-phone");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".txt": "text/plain", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".woff2": "font/woff2" };
const file = (path) => existsSync(path) && statSync(path).isFile();
createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://localhost").pathname));
  const wanted = join(ROOT, path);
  if (!wanted.startsWith(ROOT)) return response.writeHead(403).end();
  // Like the app: an address without a file ending is the page with that name. A browser may also open it directly here.
  const found = [wanted, `${wanted}.html`].find(file) ?? (extname(path) ? null : join(ROOT, "index.html"));
  if (!found) return response.writeHead(404).end();
  response.writeHead(200, { "Content-Type": TYPES[extname(found)] ?? "application/octet-stream" });
  createReadStream(found).pipe(response);
}).listen(Number(process.argv[2] ?? 3211));
