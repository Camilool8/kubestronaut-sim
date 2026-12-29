// What the theme and the code highlighter leave out.
addEventListener("DOMContentLoaded", () => {
  // The search button is named "Search" but also shows its shortcut; let the
  // name be the text on it.
  const search = document.querySelector("button[data-open-modal]");
  search?.removeAttribute("aria-label");
  search?.querySelector(":scope > span")?.removeAttribute("aria-hidden");

  // "/" opens the search, as in the course, unless it is being typed somewhere.
  search?.setAttribute("aria-keyshortcuts", `/ ${search.getAttribute("aria-keyshortcuts")}`);
  addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    e.preventDefault();
    search?.click();
  });

  // The search field loads a moment after the page. When the search is opened
  // before that, the field takes the focus as soon as it is there.
  const box = document.getElementById("starlight__search");
  if (box) {
    new MutationObserver((_, watch) => {
      const field = box.querySelector("input");
      if (!field) return;
      watch.disconnect();
      if (box.closest("dialog").open) field.focus();
    }).observe(box, { childList: true, subtree: true });
  }

  // A table that scrolls has to be reachable from the keyboard.
  const tables = document.querySelectorAll(".sl-markdown-content table");
  const resize = new ResizeObserver(() =>
    tables.forEach((t) => (t.scrollWidth > t.clientWidth ? (t.tabIndex = 0) : t.removeAttribute("tabindex"))),
  );
  tables.forEach((t) => resize.observe(t));

  // Code blocks that scroll become regions, and regions need different names.
  const blocks = [...document.querySelectorAll(".expressive-code pre")];
  const name = (pre) =>
    pre.getAttribute("role") === "region" && pre.setAttribute("aria-label", `Code block ${blocks.indexOf(pre) + 1}`);
  const watch = new MutationObserver((changes) => changes.forEach((c) => name(c.target)));
  blocks.forEach((pre) => {
    watch.observe(pre, { attributeFilter: ["role"] });
    name(pre);
  });
});
