// Publishes Markdown that lives outside this folder, unchanged on disk. The
// title is the first H1, the description the first paragraph, and links between
// files become links between pages.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { rewriteHref } from "../links.mjs";
import { pageNames } from "../nav.mjs";
import { REPO, REPO_ROOT, slugFor, sources, urlFor } from "../paths.mjs";

const git = (...args) => execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).trim();

// A shallow clone would date every page with the last commit, so it gets none.
function lastUpdated(source) {
  try {
    if (git("rev-parse", "--is-shallow-repository") !== "false") return undefined;
    const date = git("log", "-1", "--format=%cI", "--", source);
    return date ? new Date(date) : undefined;
  } catch {
    return undefined;
  }
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
      if (name[0] !== "#") return ENTITIES[name] ?? whole;
      return String.fromCodePoint(Number(name[1] === "x" ? `0${name.slice(1)}` : name.slice(1)));
    })
    .replace(/\s+/g, " ")
    .trim();

function describe(html) {
  const text = plain(html.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? "");
  if (text.length <= 160) return text;
  const sentence = text.slice(0, 160).match(/^.*[.!?](?= )/)?.[0];
  return sentence ?? `${text.slice(0, 157).replace(/\s+\S*$/, "")}...`;
}

// docs/README.md reads as a list on GitHub. Here each group is a row of the home
// page: its name, then one link per task with what it covers underneath.
function home(html) {
  const [intro, ...groups] = html.split(/(?=<div class="sl-heading-wrapper level-h2">)/);
  const rows = groups.map((group) =>
    group.replace(
      /<li>\s*(<a [^>]*>[\s\S]*?<\/a>):\s*([\s\S]*?)<\/li>/g,
      (_, link, text) => `<li>${link}<span>${text.charAt(0).toUpperCase()}${text.slice(1)}</span></li>`,
    ),
  );
  return intro + rows.map((row) => `<section class="docs-group">${row}</section>`).join("");
}

export function repoDocs() {
  return {
    name: "repo-docs",
    async load({ store, parseData, renderMarkdown, generateDigest, watcher, config }) {
      const names = pageNames();
      const add = async (source, id, file, extra) => {
        const text = readFileSync(file, "utf8");
        const heading = text.match(/^# (.+)$/m);
        if (!heading) throw new Error(`${source}: no H1 to take the title from`);
        const body = text.replace(heading[0], "");
        const rendered = await renderMarkdown(body, { fileURL: pathToFileURL(file) });
        rendered.html = rendered.html.replace(
          /(<a\b[^>]*?\shref=")([^"]*)(")/g,
          (_, open, href, close) =>
            open + rewriteHref(href.replace(/&(amp|#x26|#38);/g, "&"), source).replaceAll("&", "&amp;") + close,
        );
        // On GitHub a link may be named after the file it goes to. Here it has the
        // page's name. A link that names another file keeps its words.
        rendered.html = rendered.html.replace(
          /(<a\b[^>]*?\shref="([^"#]*)[^"]*"[^>]*>)(?:<code[^>]*>)?([\w./-]+\.md)(?:<\/code>)?(<\/a>)/g,
          (whole, open, page, file, close) =>
            names[page] && page === urlFor(slugFor(file)) ? open + names[page] + close : whole,
        );
        // A short name or command in a sentence stays on one line (theme.css).
        rendered.html = rendered.html.replace(/<code dir="auto">([^<]{1,20})<\/code>/g, '<code dir="auto" class="short">$1</code>');
        // The pages are text. Code in them is escaped, so it does not match. The
        // one script allowed is the copy button, which the renderer adds.
        const active = rendered.html.replace(/<script type="module" src="[^"]*\/_astro\/ec\.[\w-]+\.js"><\/script>/g, "").match(
          /<script\b|<[a-z][^>]*\s(?:on[a-z]+\s*=|(?:href|src)\s*=\s*["']?\s*javascript:)/i,
        );
        if (active) throw new Error(`${source}: a page may not run script: ${active[0]}`);
        // Astro writes a relative image as a placeholder for its own pages only.
        const image = rendered.html.match(/<img\b[^>]*(?:__ASTRO_IMAGE_|\ssrc="(?![a-z]+:|\/))[^>]*/i);
        if (image) throw new Error(`${source}: an image by relative path has no address on the site: ${image[0]}`);
        const data = await parseData({
          id,
          data: { title: heading[1].replaceAll("`", ""), description: describe(rendered.html), ...extra },
        });
        if (id === "index") rendered.html = home(rendered.html);
        store.set({ id, data, body, rendered, digest: generateDigest(rendered.html + JSON.stringify(data)) });
      };

      const loadAll = async () => {
        store.clear();
        for (const source of sources()) {
          const id = slugFor(source);
          await add(source, id, resolve(REPO_ROOT, source), {
            editUrl: `${REPO}/edit/main/${source}`,
            lastUpdated: lastUpdated(source),
            ...(id === "index" && { tableOfContents: false }),
          });
        }
        // The one page with no Markdown in the repository: it is about this site.
        const notFound = resolve(config.root.pathname, "src/404.md");
        await add("docs-site/src/404.md", "404", notFound, {
          template: "splash",
          editUrl: false,
          pagefind: false,
        });
      };

      await loadAll();
      watcher?.on("change", (path) => path.endsWith(".md") && loadAll());
    },
  };
}
