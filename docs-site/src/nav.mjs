// The sidebar is docs/README.md: same groups, same order, same labels.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { rewriteHref } from "./links.mjs";
import { BASE, REPO_ROOT, urlFor } from "./paths.mjs";

export function sidebar() {
  const index = readFileSync(resolve(REPO_ROOT, "docs/README.md"), "utf8");
  const groups = [];
  for (const line of index.split("\n")) {
    const heading = line.match(/^## (.+)$/);
    if (heading) {
      groups.push({ label: heading[1], items: [] });
      continue;
    }
    const item = line.match(/^- \[([^\]]+)\]\(([^)]+)\)/);
    if (item && groups.length) {
      const [, label, href] = item;
      const url = rewriteHref(href, "docs/README.md");
      // Starlight adds the base to an internal link itself.
      groups.at(-1).items.push({ label, link: url.startsWith(BASE) ? url.slice(BASE.length) : url });
    }
  }
  return [{ label: "Overview", link: "/" }, ...groups];
}

/** What the sidebar calls each page, by its address: { "/kubestronaut-sim/docs/install/": "Install", ... } */
export function pageNames() {
  const items = sidebar().flatMap((entry) => entry.items ?? []);
  return {
    [urlFor("index")]: "the documentation",
    ...Object.fromEntries(items.filter((i) => !i.link.includes("#")).map((i) => [BASE + i.link, i.label])),
  };
}
