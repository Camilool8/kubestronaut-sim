/*
 * The code panel's YAML colours: our own line tokenizer, run at build time (CodePanel.astro, FirstPaint.astro) and in the
 * browser only when the scene's state rewrites a line (def.codeLines, cards/code.ts). It colours what a reader tells apart;
 * it does not parse. yaml.test.ts holds it to the `yaml` package's lexer on 4.4's manifest; the client never imports that.
 * The other languages a lesson may show are in syntax.ts, which also picks the tokenizer for a language (tokensFor).
 */
export type YamlTok = "key" | "string" | "literal" | "comment" | "dash" | "doc" | "anchor";
export type Token = { text: string; tok: YamlTok | null };

/** A plain scalar that is a number (`.5` included), a boolean or null (YAML 1.2's core schema, plus `_` separators). */
const NUMBER = /^[-+]?(\d[\d_]*(\.\d*)?([eE][-+]?\d+)?|\.\d+([eE][-+]?\d+)?|0x[0-9a-fA-F]+|0o[0-7]+|\.(inf|Inf|INF)|\.(nan|NaN|NAN))$/;
const WORD = /^(true|True|TRUE|false|False|FALSE|null|Null|NULL|~)$/;
const BLOCK = /^[|>][-+0-9]*(?=\s|$)(?!\s*[^\s#])/; // `|` or `>`, its indicators, then only a comment: a block scalar

/** Appends a token; plain text runs merge, so ": [" is one null token. */
function push(out: Token[], text: string, tok: YamlTok | null): void {
  const prev = out[out.length - 1];
  if (text && prev && !prev.tok && !tok) prev.text += text;
  else if (text) out.push({ text, tok });
}

/** The end (exclusive) of the quoted run at `i`: `''` escapes a single quote, `\` the next character in double quotes. */
function quoted(s: string, i: number): number {
  for (let j = i + 1; j < s.length; j++) {
    if ((s[i] === '"' && s[j] === "\\") || (s[i] === "'" && s.startsWith("''", j))) j++;
    else if (s[j] === s[i]) return j + 1;
  }
  return s.length;
}

/** A `#` at the line's start or after a space starts a comment (`http://x/#frag` has none). */
const comments = (s: string, i: number) => s[i] === "#" && (i === 0 || /\s/.test(s[i - 1]!));

/** The `:` that ends a key starting at `i` (one followed by a space or the line's end, outside quotes), or -1. */
function keyColon(s: string, i: number): number {
  const q = s[i] === "'" || s[i] === '"' ? quoted(s, i) : -1;
  const m = q > 0 && /^\s*:(?=\s|$)/.exec(s.slice(q));
  if (q > 0) return m ? q + m[0].length - 1 : -1;
  if (i >= s.length || /[#&*![{|>]/.test(s[i]!)) return -1;
  for (let j = i; j < s.length; j++) {
    if (comments(s, j)) return -1;
    if (s[j] === ":" && (j + 1 === s.length || /\s/.test(s[j + 1]!))) return j;
  }
  return -1;
}

/** Where a plain scalar starting at `i` ends: at a comment, and in a flow collection also at `,[]{}` or a `: `. */
function plainEnd(s: string, i: number, flow: boolean): number {
  let j = i + 1;
  while (j < s.length && !comments(s, j) && !(flow && (/[,[\]{}]/.test(s[j]!) || /^:(\s|$|[,\]}])/.test(s.slice(j))))) j++;
  return i + s.slice(i, j).trimEnd().length;
}

/** A value from `i` to the line's end. Returns whether it opens a block scalar (`|` or `>`). */
function value(s: string, i: number, out: Token[]): boolean {
  let depth = 0; // inside a flow collection ([...], {...}) when above 0
  let block = false;
  while (i < s.length) {
    const c = s[i]!;
    let [end, tok]: [number, YamlTok | null] = [i + 1, null];
    if (/\s/.test(c)) end = i + /^\s+/.exec(s.slice(i))![0].length;
    else if (comments(s, i)) [end, tok] = [s.length, "comment"];
    else if (c === "[" || c === "{") depth++;
    else if (depth && "]},:".includes(c)) depth -= Number(c === "]" || c === "}"); // a bracket or a separator
    else if (c === "&" || c === "*" || c === "!") [end, tok] = [i + /^[^\s,[\]{}]+/.exec(s.slice(i))![0].length, "anchor"];
    else if (!depth && BLOCK.test(s.slice(i))) [end, block] = [i + BLOCK.exec(s.slice(i))![0].length, true];
    else {
      end = c === "'" || c === '"' ? quoted(s, i) : plainEnd(s, i, depth > 0);
      // In a flow collection, an item followed by a `:` is a key ({a: 1}).
      const text = s.slice(i, end);
      tok = depth && /^\s*:(\s|$|[,\]}])/.test(s.slice(end)) ? "key" : NUMBER.test(text) || WORD.test(text) ? "literal" : "string";
    }
    push(out, s.slice(i, end), tok);
    i = end;
  }
  return block;
}

/** One token list per line; a block scalar after `|` or `>` makes the deeper-indented lines below it strings. */
export function yamlLines(lines: readonly string[]): Token[][] {
  let block = -1; // a block scalar's lines are indented deeper than this; -1 outside one
  return lines.map((s) => {
    const out: Token[] = [];
    let i = /^\s*/.exec(s)![0].length;
    push(out, s.slice(0, i), null);
    if (block >= 0 && (i === s.length || i > block)) {
      push(out, s.slice(i), "string");
      return out;
    }
    let parent = i;
    const doc = /^(---|\.\.\.)(?=\s|$)/.exec(s);
    if (doc) push(out, doc[0], "doc");
    for (let m; !doc && (m = /^-(\s+|$)/.exec(s.slice(i))); i += m[0].length) {
      parent = i;
      push(out, "-", "dash");
      push(out, m[1]!, null);
    }
    const colon = doc ? -1 : keyColon(s, i);
    if (colon >= 0) {
      const key = s.slice(i, colon).trimEnd();
      push(out, key, "key");
      push(out, s.slice(i + key.length, colon + 1), null);
      [parent, i] = [i, colon + 1];
    }
    block = value(s, doc ? 3 : i, out) ? parent : -1;
    return out;
  });
}

/** Replaces `el`'s children with the tokens: text nodes, and a `span.tok-<tok>` for each coloured one (no markup). */
export function writeTokens(el: Element, tokens: readonly Token[]): void {
  const doc = el.ownerDocument;
  const span = (t: Token) => Object.assign(doc.createElement("span"), { className: `tok-${t.tok}`, textContent: t.text });
  el.replaceChildren(...tokens.map((t) => (t.tok ? span(t) : doc.createTextNode(t.text))));
}
