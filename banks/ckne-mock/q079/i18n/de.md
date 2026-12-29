<!-- options-digest: 77c69b826b8e -->

## Question

Welcher HTTPRoute-Filter fügt allen an das Backend weitergeleiteten Requests einen Header hinzu (z. B. X-Env: prod)?

## Options

- requestHeaderModifier
- corsPolicy
- urlRewrite
- responseHeaderModifier

## Solution

**requestHeaderModifier** ist die richtige Antwort: Der Filter `RequestHeaderModifier` (add/set/remove) wirkt auf dem Request-Pfad (analog ResponseHeaderModifier für Antworten). `URLRewrite` ändert Hostname/Pfad; `RequestMirror` spiegelt Traffic auf ein anderes Backend.
