// Code in the docs has the app's own colours: its tokenizer reads the block and
// its tokens colour it, so a command or a manifest looks the same everywhere.
import { definePlugin, InlineStyleAnnotation } from "@astrojs/starlight/expressive-code";
import { readFileSync } from "node:fs";
import { codeTokens } from "../../ui/src/lib/highlight.ts";

const css = readFileSync(new URL("../../ui/src/styles/tokens.css", import.meta.url), "utf8");

/** The value of a token in the block that starts with `selector`. */
function token(selector, name) {
  const block = css.slice(css.indexOf(`${selector} {`));
  const value = block.slice(0, block.indexOf("\n}")).match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
  if (!value) throw new Error(`tokens.css has no --${name} in ${selector}`);
  return value;
}

// The same pairs as the `.tok-` rules in ui/src/theme.css.
const ROLES = { key: "key", string: "string", literal: "number", comment: "comment", dash: "flag", doc: "flag", anchor: "variable" };
const SELECTORS = { dark: ':root[data-theme="dark"]', light: ":root" };

export const codeThemes = Object.entries(SELECTORS).map(([type, selector]) => ({
  name: `kubestronaut-${type}`,
  type,
  colors: { "editor.background": token(selector, "surface"), "editor.foreground": token(selector, "text") },
  tokenColors: [],
}));

const colours = Object.values(SELECTORS).map((selector) =>
  Object.fromEntries(Object.entries(ROLES).map(([tok, name]) => [tok, token(selector, `syntax-${name}`)])),
);

export const codeColours = definePlugin({
  name: "kubestronaut-code-colours",
  hooks: {
    performSyntaxAnalysis: ({ codeBlock }) => {
      codeTokens(codeBlock.language, codeBlock.code).forEach((tokens, n) => {
        let columnStart = 0;
        for (const { text, tok } of tokens) {
          const inlineRange = { columnStart, columnEnd: columnStart + text.length };
          columnStart = inlineRange.columnEnd;
          if (!tok) continue;
          colours.forEach((of, styleVariantIndex) => {
            codeBlock.getLine(n)?.addAnnotation(new InlineStyleAnnotation({ inlineRange, color: of[tok], styleVariantIndex, renderPhase: "earliest" }));
          });
        }
      });
    },
  },
});
