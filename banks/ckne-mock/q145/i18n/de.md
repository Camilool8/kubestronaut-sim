<!-- options-digest: db1ce0e8f19e -->

## Question

Was matcht eine HTTPRoute, die OHNE jegliche matches deklariert wurde?

## Options

- Nichts — matches ist Pflicht
- Alles, als PathPrefix /
- Nur GET /
- Nur HTTPS

## Solution

**Alles, als PathPrefix /** ist die richtige Antwort: Ohne explizite matches wird `PathPrefix /` angenommen — eine Catch-all-Route. Kombiniert mit den Präzedenzregeln (spezifischste gewinnt) erklärt ein verirrtes Catch-all viele "warum hat DIESE Route bedient?"-Fälle.
