Deployment `ledger` in Namespace `indus` never started. Its Pod waits for the
claim `ledger-data`, and the claim gets no volume.

The storage team prepared two volumes of class `indus-disk` for this Namespace.
Nothing in the cluster creates more of them.

1. Make the claim `ledger-data` bind to one of the two volumes. It has to ask for
   at least `2Gi`. Only one Pod writes to it, so it needs
   no shared access. Keep its name and its class.
2. The data has to stay when somebody deletes the claim one day. Set this on the
   volume the claim uses.
3. The Pod of `ledger` has to be `Ready`.

Leave the Deployment as it is, and change nothing else on the two volumes.
