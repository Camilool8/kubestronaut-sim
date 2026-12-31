import { tokensFor } from "./syntax.ts";
import type { Token } from "./yaml.ts";

/** What a bank's code block says it is, and the tokenizer that reads it. */
const LANGUAGES = new Map<string, string>([
  ...["yaml", "json", "dockerfile", "toml", "ini", "go"].map((name) => [name, name] as const),
  // Go's comments, strings and most of its words are JavaScript's too.
  ["js", "go"],
  ...["bash", "sh", "shell", "powershell"].map((name) => [name, "shell"] as const),
]);

/** The coloured parts of each line of a code block. A language that is not in the list stays plain. */
export function codeTokens(language: string, code: string): Token[][] {
  return tokensFor(LANGUAGES.get(language) ?? "text", code.split("\n"));
}
