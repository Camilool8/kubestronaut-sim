import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { readFileSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { codeColours, codeThemes } from "./src/code-colours.mjs";
import { sidebar } from "./src/nav.mjs";
import { BASE, LANDING, REPO, SITE } from "./src/paths.mjs";

// The landing page owns the favicon.
const favicon = {
  name: "landing-favicon",
  hooks: {
    "astro:build:done": ({ dir }) =>
      copyFile(new URL("../site/favicon.svg", import.meta.url), new URL("favicon.svg", dir)),
  },
};

export default defineConfig({
  site: SITE,
  base: BASE,
  trailingSlash: "always",
  devToolbar: { enabled: false },
  // Straight quotes and double hyphens stay as written: `--all` is a flag.
  markdown: { processor: unified({ smartypants: false }) },
  integrations: [
    starlight({
      title: "kubestronaut-sim docs",
      description: "Documentation for kubestronaut-sim, an exam simulator you run yourself.",
      social: [{ icon: "github", label: "GitHub", href: REPO }],
      sidebar: sidebar(),
      pagination: false,
      tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 3 },
      // The Markdown is outside src/, so Starlight is told to treat it as its own.
      markdown: { processedDirs: [".."] },
      customCss: ["./src/styles/theme.css"],
      expressiveCode: {
        themes: codeThemes,
        // No window chrome around commands.
        defaultProps: { frame: "code" },
        // The app's tokenizer colours the code, not Shiki.
        shiki: false,
        plugins: [codeColours],
        styleOverrides: {
          borderRadius: "8px",
          borderColor: "var(--ks-border)",
          codeFontFamily: "var(--sl-font-mono)",
          codeBackground: "var(--ks-code)",
          frames: {
            shadowColor: "transparent",
            terminalBackground: "var(--ks-code)",
            terminalTitlebarBackground: "var(--ks-code)",
            terminalTitlebarBorderBottomColor: "var(--ks-border)",
            editorTabBarBackground: "var(--ks-code)",
            editorActiveTabBackground: "var(--ks-code)",
          },
        },
      },
      components: {
        Footer: "./src/components/Footer.astro",
        Header: "./src/components/Header.astro",
        MobileMenuFooter: "./src/components/MobileMenuFooter.astro",
        ThemeProvider: "./src/components/ThemeProvider.astro",
        ThemeSelect: "./src/components/ThemeSelect.astro",
      },
      head: [
        { tag: "meta", attrs: { name: "theme-color", content: "#f6f8fc", media: "(prefers-color-scheme: light)" } },
        { tag: "meta", attrs: { name: "theme-color", content: "#101728", media: "(prefers-color-scheme: dark)" } },
        { tag: "script", content: readFileSync(new URL("./src/a11y.js", import.meta.url), "utf8") },
        { tag: "meta", attrs: { property: "og:image", content: `${LANDING}og.png` } },
        { tag: "meta", attrs: { property: "og:image:width", content: "1200" } },
        { tag: "meta", attrs: { property: "og:image:height", content: "630" } },
        { tag: "meta", attrs: { name: "twitter:image", content: `${LANDING}og.png` } },
      ],
    }),
    favicon,
  ],
});
