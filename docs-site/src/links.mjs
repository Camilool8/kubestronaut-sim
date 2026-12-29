// The Markdown links to files, as GitHub reads it. The site needs page addresses.
import { existsSync, statSync } from "node:fs";
import { dirname, posix, resolve } from "node:path";
import { REPO, REPO_ROOT, slugFor, sources, urlFor } from "./paths.mjs";

export function rewriteHref(href, source) {
  // A link with a scheme, to this page, or already a site address stays as it is.
  if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href)) return href;
  const [address, anchor] = href.split("#");
  const path = decodeURIComponent(address.split("?")[0]);
  const target = posix.normalize(posix.join(dirname(source), path)).replace(/\/$/, "");
  const hash = anchor ? `#${anchor}` : "";
  if (sources().includes(target)) return urlFor(slugFor(target)) + hash;
  const file = resolve(REPO_ROOT, target);
  if (target.startsWith("..") || !existsSync(file)) {
    throw new Error(`${source}: link to a file that does not exist: ${href}`);
  }
  const kind = statSync(file).isDirectory() ? "tree" : "blob";
  return `${REPO}/${kind}/main/${target}${hash}`;
}
