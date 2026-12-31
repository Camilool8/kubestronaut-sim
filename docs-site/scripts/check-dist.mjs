// Fails the build when the built site has a broken internal link or anchor,
// asks another host for anything, or has another theme switch than the landing
// page. Runs as part of `npm run build`.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const dist = new URL("../dist/", import.meta.url).pathname;
const landing = new URL("../../site/", import.meta.url).pathname;
const ORIGIN = "https://camilool8.github.io";
const SITE = "/kubestronaut-sim/";
const DOCS = `${SITE}docs/`;

const files = readdirSync(dist, { recursive: true }).map(String);
const pages = files.filter((f) => f.endsWith(".html"));
const ids = new Map();
const failures = [];
let links = 0;

// Code blocks carry their own text in data-code, which is not markup.
const read = (file) => readFileSync(file, "utf8").replace(/\sdata-code="[^"]*"/g, "");
const decode = (s) => s.replaceAll("&amp;", "&").replaceAll("&#38;", "&").replaceAll("&#x26;", "&");

function idsOf(file) {
  if (!ids.has(file)) {
    ids.set(file, new Set([...read(file).matchAll(/<[a-z][^>]*?\sid="([^"]*)"/g)].map((m) => decode(m[1]))));
  }
  return ids.get(file);
}

/** The file that would answer for a path on the published site. */
function fileFor(path) {
  if (!path.startsWith(SITE)) return null;
  let file = path.startsWith(DOCS) ? join(dist, path.slice(DOCS.length)) : join(landing, path.slice(SITE.length));
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!path.endsWith("/")) return null;
    file = join(file, "index.html");
  }
  return existsSync(file) ? file : null;
}

for (const page of pages) {
  const url = new URL(DOCS + page.replace(/index\.html$/, ""), ORIGIN);
  for (const [, tag, attrs] of read(join(dist, page)).matchAll(/<(a|link|script|img|source)\b([^>]*)>/g)) {
    const value = attrs.match(/\s(?:href|src|srcset)="([^"]*)"/)?.[1];
    if (value === undefined) continue;
    const target = new URL(decode(value), url);
    const fetched = tag === "a" ? false : tag !== "link" || /rel="(stylesheet|preload|modulepreload|icon|shortcut icon|preconnect|dns-prefetch)"/.test(attrs);
    if (target.origin !== ORIGIN) {
      if (fetched && target.protocol !== "data:") failures.push(`${page}: loads from another host: ${value}`);
      continue;
    }
    // The other projects on this host are not part of this build.
    if (!target.pathname.startsWith(SITE)) continue;
    // The 404 page is served for any address, so it has no page of its own.
    if (tag === "link" && /rel="(canonical|alternate)"/.test(attrs) && page === "404.html") continue;
    links++;
    const file = fileFor(decodeURIComponent(target.pathname));
    if (!file) {
      failures.push(`${page}: broken link: ${value}`);
    } else if (target.hash && file.endsWith(".html") && !idsOf(file).has(decodeURIComponent(target.hash.slice(1)))) {
      failures.push(`${page}: no such anchor: ${value}`);
    }
  }
}

for (const css of files.filter((f) => f.endsWith(".css"))) {
  if (/url\(\s*["']?(https?:)?\/\//.test(readFileSync(join(dist, css), "utf8"))) {
    failures.push(`${relative(dist, join(dist, css))}: a stylesheet loads from another host`);
  }
}

// The theme switch is the landing page's: same choices, names and drawings.
const shapes = (html) =>
  [...html.matchAll(/<button\b([^>]*\sdata-set-theme="(\w+)"[^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, value, inside]) =>
    [
      value,
      attrs.match(/\saria-label="([^"]*)"/)?.[1] ?? inside.replace(/<[^>]*>/g, "").trim(),
      ...[...inside.matchAll(/\s(d|points|cx|cy|r|x|y|rx|width|height)="([^"]*)"/g)].map((m) => m[1] + m[2]),
    ].join(" "),
  );
const wanted = [...new Set(shapes(read(join(landing, "index.html"))))].sort();
const shown = [...new Set(shapes(read(join(dist, "index.html"))))].sort();
if (wanted.length !== 6 || wanted.join("\n") !== shown.join("\n")) {
  failures.push(`the theme switch differs from the landing page:\n  landing: ${wanted.join(" | ")}\n  docs:    ${shown.join(" | ")}`);
}

// On GitHub a link may be named after the file it goes to. A page has a name.
for (const page of pages) {
  for (const [, slug, name] of read(join(dist, page)).matchAll(/<a\b[^>]*href="\/kubestronaut-sim\/docs\/([\w-]+)\/[^>]*>(?:<code[^>]*>)?([\w./-]+\.md)</g)) {
    if (name.split("/").pop().toLowerCase() === `${slug}.md`) failures.push(`${page}: a link to a page is named after a file: ${name}`);
  }
}

// Commands and files have the app's colours: a block with none came out plain.
// The dark theme's colour is the first of the two.
const tokensCss = readFileSync(new URL("../../ui/src/styles/tokens.css", import.meta.url), "utf8");
const [lightKey, darkKey] = [...tokensCss.matchAll(/--syntax-key: (#\w+);/g)].map((m) => m[1]);
if (!read(join(dist, "install/index.html")).includes(`style="--0:${darkKey};--1:${lightKey}"`)) {
  failures.push(`a command's name is not ${darkKey} in the dark theme and ${lightKey} in the light one`);
}
for (const page of pages) {
  for (const [, language, code] of read(join(dist, page)).matchAll(/<pre\b[^>]*data-language="(bash|sh|powershell|yaml|json|ini|js)"[^>]*>([\s\S]*?)<\/pre>/g)) {
    if (!/style="--0:#/.test(code)) failures.push(`${page}: a ${language} block has no colours: ${code.replace(/<[^>]*>/g, "").slice(0, 60)}`);
  }
}

if (failures.length) {
  for (const f of failures) console.error(`check-dist: ${f}`);
  process.exit(1);
}
console.log(`check-dist: ${links} internal links in ${pages.length} pages resolve, nothing loads from another host`);
