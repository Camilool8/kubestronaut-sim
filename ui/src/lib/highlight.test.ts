import { describe, expect, test } from "vitest";
import { codeTokens } from "./highlight";

const coloured = (language: string, code: string) =>
  codeTokens(language, code)
    .flat()
    .filter((t) => t.tok)
    .map((t) => [t.tok, t.text]);

describe("codeTokens", () => {
  test("a command shows its name, its flags and its strings", () => {
    const expected = [["key", "kubectl"], ["dash", "-n"], ["string", "'{.spec}'"]];
    for (const language of ["bash", "sh", "shell", "powershell"]) {
      expect(coloured(language, "kubectl get pod web -n shop '{.spec}'"), language).toEqual(expected);
    }
  });

  test("a manifest shows its keys and its values", () => {
    expect(coloured("yaml", "kind: Pod\nreplicas: 2")).toEqual([["key", "kind"], ["string", "Pod"], ["key", "replicas"], ["literal", "2"]]);
  });

  test("a manifest written by a command has the manifest's colours", () => {
    expect(coloured("bash", "kubectl apply -f - <<EOF\nkind: Pod\nEOF")).toContainEqual(["key", "kind"]);
  });

  test("a language with no colours, or none, stays plain text", () => {
    for (const language of ["", "text", "vim", "constructor"]) expect(coloured(language, "set -x 1"), language).toEqual([]);
  });

  test("the text is the same with and without colours", () => {
    const code = "cat > pod.yaml <<'EOF'\nkind: Pod\n\n  a: \"b\"\nEOF\nkubectl get po | grep -c \"x y\" && echo $HOME # done";
    for (const language of ["bash", "yaml", "json", "vim"]) {
      expect(codeTokens(language, code).map((l) => l.map((t) => t.text).join("")).join("\n")).toBe(code);
    }
  });
});
