import type { Token } from "../lib/yaml";

/** One line of code: a `tok-` span for each coloured part (theme.css). */
export function CodeTokens({ tokens }: { tokens: readonly Token[] }) {
  return (
    <>
      {tokens.map((t, i) =>
        t.tok ? (
          <span key={i} className={`tok-${t.tok}`}>
            {t.text}
          </span>
        ) : (
          t.text
        ),
      )}
    </>
  );
}
