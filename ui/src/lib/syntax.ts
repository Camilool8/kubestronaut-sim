/*
 * The colours of every file and command on the site. Like yaml.ts, these are line tokenizers that colour what a reader
 * tells apart; they do not parse. The simulator's screens use copies of both files, so code looks the same there: change
 * them here, then copy them (docs/ARCHITECTURE.md). Every language uses the same seven colour roles (yaml.ts YamlTok), so
 * a keyword in Go, an instruction in a Dockerfile and a key in YAML are the same blue:
 *
 *   key      what the line is about: a key, an instruction, a command, a keyword
 *   string   quoted text, and the value of an INI key
 *   literal  numbers, booleans, null
 *   comment  comments
 *   dash     flags (--from, -it) and YAML's list dash
 *   doc      section headers ([Service], [plugins."io.containerd..."]) and YAML's document marks
 *   anchor   variables and template actions ($HOME, ${VERSION}, {{ .Values.image }}) and YAML's anchors
 *
 * The one invariant every tokenizer keeps: a line's tokens, joined, are the line (syntax.test.ts).
 */
import { yamlLines, type Token, type YamlTok } from "./yaml.ts";

/** The languages a lesson's code panel can show (def.code.language). `text` is shown uncoloured. */
export const CODE_LANGUAGES = ["yaml", "helm", "dockerfile", "shell", "json", "toml", "ini", "go", "text"] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

type Tok = YamlTok | null;
/** A sticky pattern and the role of what it matches (or a function of the match and the rest of the line). */
type Rule = [RegExp, Tok | ((text: string, rest: string) => Tok)];

function push(out: Token[], text: string, tok: Tok): void {
  const prev = out[out.length - 1];
  if (text && prev && !prev.tok && !tok) prev.text += text;
  else if (text) out.push({ text, tok });
}

/** Tokenizes `s` from `i` with the first rule that matches at each position; anything else is plain text. */
function scan(s: string, i: number, rules: readonly Rule[], out: Token[]): void {
  while (i < s.length) {
    let end = i + 1;
    let tok: Tok = null;
    for (const [re, role] of rules) {
      re.lastIndex = i;
      const m = re.exec(s);
      if (!m || !m[0]) continue;
      end = i + m[0].length;
      tok = typeof role === "function" ? role(m[0], s.slice(end)) : role;
      break;
    }
    push(out, s.slice(i, end), tok);
    i = end;
  }
}

const DQ = /"(?:[^"\\]|\\.)*"?/y;
const SQ = /'[^']*'?/y;
const HASH = /(?<![^\s])#.*/y; // a # at the line's start or after a space
const VAR = /\$\{[^}]*\}?|\$env:\w+|\$[A-Za-z_]\w*|\$[0-9@#?$!*]/y;
const FLAG = /(?<![^\s])--?[A-Za-z][\w-]*/y;
const leading = (s: string) => /^\s*/.exec(s)![0].length;
const continues = (s: string) => /\\\s*$/.test(s);

/* ---------------------------------------------------------------------------------------------------------- shell */

const SHELL_PREFIX = new Set(["sudo", "env", "xargs", "then", "do", "else", "elif", "if", "while", "until", "time", "exec", "!"]);
/** The rest of a quoted text that began on a line above, with its closing quote when it is on this line. */
const QUOTE_END: Record<string, RegExp> = { '"': /^(?:[^"\\]|\\.)*"/, "'": /^[^']*'/ };

/** What a shell line leaves to the line below it. */
interface ShellState {
  /** Whether the next bare word is a command's name (`a && \` ends a line that way). */
  command: boolean;
  /** The quote that is still open. */
  quote?: string;
  /** The end mark of a file written in place: `cat > pod.yaml <<'EOF'`. */
  mark?: string;
}

/** One shell line from `i`; `state` is read and then set for the line below. */
function shell(s: string, i: number, out: Token[], state: ShellState): void {
  delete state.quote;
  delete state.mark;
  const quoted = (text: string): Tok => {
    if (text.length < 2 || !QUOTE_END[text[0]!]!.test(text.slice(1))) state.quote = text[0]!;
    return "string";
  };
  const rules: Rule[] = [
    [HASH, "comment"],
    [/<<<|\(\(/y, null], // a here-string, and arithmetic with its own <<
    [/<<-?\s*(['"]?)[A-Za-z_]\w*\1/y, (text) => ((state.mark = /\w+/.exec(text)![0]), null)],
    [DQ, quoted],
    [SQ, quoted],
    [VAR, "anchor"],
    [/\|\||&&|\$\(|[|;(]|(?<![>&<])&(?![>&\d])/y, () => ((state.command = true), null)],
    [/[{}]+(?=\s|;|$)/y, null], // around a function's lines, and xargs' {}
    [/\\\s*$/y, null], // the backslash that continues the line is not a command
    [FLAG, "dash"],
    [/[A-Za-z_]\w*=[^\s|;&"'$]*/y, null], // an assignment (VAR=value): not the command, and its value is not one either
    [/\w+\((?!\))/y, () => ((state.command = false), null)], // a function of a query language: rate(requests[5m])
    [
      /(?:\\.|[^\s|;&()<>"'$#=\\])+/y,
      (word) => {
        if (!state.command) return null;
        state.command = SHELL_PREFIX.has(word);
        return "key";
      },
    ],
  ];
  scan(s, i, rules, out);
}

function shellLines(lines: readonly string[]): Token[][] {
  const out: Token[][] = [];
  const state: ShellState = { command: true };
  for (let n = 0; n < lines.length; n++) {
    const s = lines[n]!;
    const line: Token[] = [];
    let i = leading(s);
    // A quote that closes nowhere below is a stray one, and ends with its line.
    const { quote } = state;
    const end = quote ? QUOTE_END[quote]!.exec(s)?.[0].length : 0;
    if (quote && (end !== undefined || lines.slice(n + 1).some((l) => l.includes(quote)))) {
      push(line, s.slice(0, end), "string");
      out.push(line);
      if (end === undefined) continue;
      i = end;
    } else {
      push(line, s.slice(0, i), null);
      out.push(line);
      if (quote) state.command = true;
    }
    shell(s, i, line, state);
    if (!state.quote && !continues(s)) state.command = true;

    const last = state.mark ? lines.findIndex((l, k) => k > n && l.trim() === state.mark) : -1;
    if (last < 0) continue;
    // The lines up to the end mark are the text of the file.
    const name = />\s*([^\s<>|&]+)/.exec(s)?.[1];
    const language = name ? languageOf(name) : /\s-f\s*-(\s|$)/.test(s) ? "yaml" : "text";
    out.push(...tokensFor(language, lines.slice(n + 1, last)), [{ text: lines[last]!, tok: "doc" }]);
    n = last;
  }
  return out;
}

/* ----------------------------------------------------------------------------------------------------- dockerfile */

const DOCKER_ARGS: Rule[] = [
  [DQ, "string"],
  [SQ, "string"],
  [VAR, "anchor"],
  [/(?<![^\s])--[A-Za-z][\w-]*/y, "dash"],
  [/(?<=\s)(?:AS|as)(?=\s)/y, "key"],
  [/(?<![^\s=])\d+(?![^\s])/y, "literal"], // a number on its own (USER 65532), not the 1.23 of golang:1.23
];
const DOCKER_SHELL = /^(RUN|CMD|ENTRYPOINT|HEALTHCHECK|SHELL)$/i;

function dockerfileLines(lines: readonly string[]): Token[][] {
  let cont: "shell" | "args" | null = null; // the instruction a trailing backslash carried onto this line
  const state: ShellState = { command: true }; // in a continued RUN: whether this line starts with a command
  return lines.map((s) => {
    const out: Token[] = [];
    let i = leading(s);
    push(out, s.slice(0, i), null);
    if (s[i] === "#") {
      push(out, s.slice(i), "comment"); // a comment line does not end a continued instruction
      return out;
    }
    let mode = cont;
    if (!mode) {
      const word = /^[A-Za-z]+/.exec(s.slice(i))?.[0] ?? "";
      push(out, word, word ? "key" : null);
      i += word.length;
      mode = DOCKER_SHELL.test(word) ? "shell" : "args";
    }
    // The exec form (CMD ["nginx", "-g"]) is a JSON array, not a shell line.
    if (mode === "shell" && !/^\s*\[/.test(s.slice(i))) {
      if (!cont) state.command = true;
      shell(s, i, out, state);
    } else scan(s, i, DOCKER_ARGS, out);
    cont = continues(s) ? mode : null;
    return out;
  });
}

/* ----------------------------------------------------------------------------------------------- json, toml, ini */

const JSON_RULES: Rule[] = [
  [/"(?:[^"\\]|\\.)*"?/y, (_, rest) => (/^\s*:/.test(rest) ? "key" : "string")],
  [/-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?|\b(?:true|false|null)\b/y, "literal"],
];

const TOML_VALUE: Rule[] = [
  [HASH, "comment"],
  [/"""|'''/y, "string"],
  [DQ, "string"],
  [SQ, "string"],
  [/\b(?:true|false|inf|nan)\b|[-+]?\b\d[\d_:.TZ+-]*\b/y, "literal"],
];

function tomlLines(lines: readonly string[]): Token[][] {
  return lines.map((s) => {
    const out: Token[] = [];
    let i = leading(s);
    push(out, s.slice(0, i), null);
    const section = /^\[\[?[^\]#]*\]\]?/.exec(s.slice(i));
    const key = /^[A-Za-z0-9_."'-]+(?=\s*=)/.exec(s.slice(i));
    if (section) push(out, section[0], "doc");
    else if (key) push(out, key[0], "key");
    i += (section ?? key)?.[0].length ?? 0;
    scan(s, i, TOML_VALUE, out);
    return out;
  });
}

const INI_LITERAL = /^(?:[-+]?\d+(?:\.\d+)?|true|false|yes|no|on|off)$/i;

/** INI as systemd units and sysctl files use it: [Section], key=value, and # or ; comment lines. */
function iniLines(lines: readonly string[]): Token[][] {
  let cont = false; // a value continued with a trailing backslash (ExecStart=... \)
  return lines.map((s) => {
    const out: Token[] = [];
    const i = leading(s);
    push(out, s.slice(0, i), null);
    const rest = s.slice(i);
    const eq = rest.indexOf("=");
    const name = rest.slice(0, eq).trimEnd();
    const text = rest.slice(eq + 1).trimStart();
    if (rest[0] === "#" || rest[0] === ";") push(out, rest, "comment");
    else if (cont) push(out, rest, "string");
    else if (/^\[[^\]]*\]\s*$/.test(rest)) push(out, rest, "doc");
    else if (eq > 0) {
      push(out, name, "key");
      push(out, rest.slice(name.length, rest.length - text.length), null);
      push(out, text, INI_LITERAL.test(text.trim()) ? "literal" : "string");
    } else push(out, rest, null);
    cont = rest[0] !== "#" && rest[0] !== ";" && continues(s);
    return out;
  });
}

/* -------------------------------------------------------------------------------------------------------------- go */

const GO_KEYWORDS = new Set(
  "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var".split(" "),
);
const GO_LITERALS = new Set(["true", "false", "nil", "iota"]);
const GO_RULES: Rule[] = [
  [/\/\/.*/y, "comment"],
  [/\/\*.*?(?:\*\/|$)/y, "comment"],
  [DQ, "string"],
  [/`[^`]*`?/y, "string"],
  [/'(?:[^'\\]|\\.)+'/y, "string"],
  [/[A-Za-z_]\w*/y, (word) => (GO_KEYWORDS.has(word) ? "key" : GO_LITERALS.has(word) ? "literal" : null)],
  [/\b(?:0x[0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][-+]?\d+)?)\b/y, "literal"],
];

/* ------------------------------------------------------------------------------------------------------------ helm */

/**
 * A Helm template: YAML with {{ actions }}. Each action is hidden from the YAML tokenizer behind a word of the same
 * length, so the YAML around it keeps its colours, and is then coloured as one `anchor` token.
 */
function helmLines(lines: readonly string[]): Token[][] {
  const ACTION = /\{\{.*?(?:\}\}|$)/g;
  const masked = lines.map((s) => s.replace(ACTION, (a) => "x".repeat(a.length)));
  return yamlLines(masked).map((tokens, n) => {
    const s = lines[n]!;
    const actions = [...s.matchAll(ACTION)].map((m) => [m.index, m.index + m[0].length] as const);
    const out: Token[] = [];
    let at = 0;
    for (const t of tokens) {
      const end = at + t.text.length;
      let i = at;
      for (const [a, b] of actions) {
        if (b <= i || a >= end) continue;
        push(out, s.slice(i, Math.max(i, a)), t.tok);
        // One span per action even when YAML cut it in two.
        const last = out[out.length - 1];
        const piece = s.slice(Math.max(i, a), Math.min(end, b));
        if (a < i && last?.tok === "anchor") last.text += piece;
        else out.push({ text: piece, tok: "anchor" });
        i = Math.min(end, b);
      }
      push(out, s.slice(i, end), t.tok);
      at = end;
    }
    return out;
  });
}

/* ------------------------------------------------------------------------------------------------------------------ */

const byLine = (rules: readonly Rule[]) => (lines: readonly string[]) =>
  lines.map((s) => {
    const out: Token[] = [];
    scan(s, 0, rules, out);
    return out;
  });

const TOKENIZERS: Record<CodeLanguage, (lines: readonly string[]) => Token[][]> = {
  yaml: yamlLines,
  helm: helmLines,
  dockerfile: dockerfileLines,
  shell: shellLines,
  json: byLine(JSON_RULES),
  toml: tomlLines,
  ini: iniLines,
  go: byLine(GO_RULES),
  text: (lines) => lines.map((text) => [{ text, tok: null }]),
};

/** One token list per line. A language with no tokenizer (none, by the type) is shown as plain text. */
export function tokensFor(language: string, lines: readonly string[]): Token[][] {
  const tokenize = (TOKENIZERS as Record<string, (typeof TOKENIZERS)[CodeLanguage] | undefined>)[language] ?? TOKENIZERS.text;
  return tokenize(lines).map((tokens, i) => (tokens.length ? tokens : [{ text: lines[i]!, tok: null }]));
}

const EXTENSIONS: Record<string, CodeLanguage> = {
  yaml: "yaml", yml: "yaml", json: "json", toml: "toml", sh: "shell", go: "go",
  ini: "ini", conf: "ini", service: "ini", wslconfig: "ini",
};

/** The language of a file, from its name. */
export function languageOf(name: string): CodeLanguage {
  if (/(^|\/)Dockerfile$/.test(name)) return "dockerfile";
  return EXTENSIONS[/\.(\w+)$/.exec(name)?.[1]?.toLowerCase() ?? ""] ?? "text";
}

/** What starts a comment in the language: the mark the panel puts before a line's note (def text codeComments). */
export function commentMark(language: string): string {
  return language === "go" ? "//" : "#";
}
