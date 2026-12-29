<!-- options-digest: 1d6b4015f3d3 -->

## Question

Das CNI nutzt MTU 1450 an Pod-Interfaces, das physische Netz kann Jumbo Frames (9000). Welche Einstellung holt mit VXLAN die maximale Performance heraus?

## Options

- VXLAN deaktivieren
- MTU 65535 in den Pods
- MTU erhöhen: 9000 physisch, 8950 Pods
- Bei 1450 bleiben — mit jedem VXLAN verpflichtend

## Solution

**MTU erhöhen: 9000 physisch, 8950 Pods** ist die richtige Antwort: Das Pod-Limit ist immer physische MTU − Overhead (~50 bei VXLAN). Mit Ende-zu-Ende-Jumbo-Frames vervielfacht 8950 den Durchsatz datenintensiver Workloads. Der übliche Fehler: nur eine Seite erhöhen.
