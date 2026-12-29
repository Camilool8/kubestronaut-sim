<!-- options-digest: 4323a64d7526 -->

## Question

Bei Multus mit Sekundärnetzen auf mehreren Nodes: Warum ist das whereabouts-IPAM dem host-local vorzuziehen?

## Options

- Weil host-local externes DHCP verlangt
- Weil host-local eine IP auf zwei Nodes doppelt vergeben kann
- Weil es bei jeder CNI-ADD- und -DEL-Operation schneller ist
- Weil whereabouts nur IPv6 unterstützt

## Solution

**Weil host-local eine IP auf zwei Nodes doppelt vergeben kann** ist die richtige Antwort: `host-local` hält den Zustand nur auf der Node-Platte — zwei Nodes können im Sekundärnetz dieselbe IP vergeben. `whereabouts` verzeichnet Zuteilungen in Cluster-CRDs und garantiert Eindeutigkeit über alle Nodes.
