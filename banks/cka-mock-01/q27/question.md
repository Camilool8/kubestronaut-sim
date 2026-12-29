Namespace `carina` runs the bookkeeping service as Deployment `ledger`,
with 3 replicas of one container named `app`. The latest release went
wrong: its rollout never finishes, and Pods of the release before it are
the ones still serving.

When you are done, all of this must be true:

1. `ledger` is back on the last revision that worked.

2. ConfigMap `ledger-config` in `carina` holds:

   | Key | Value |
   |---|---|
   | `LEDGER_MODE` | `double-entry` |
   | `LEDGER_CURRENCY` | `DOP` |

3. Secret `ledger-db` in `carina` holds the key `password`. Its value is
   the password that `ledger` carries today as plain text in the variable
   `LEDGER_PASSWORD`, and nothing more.

4. Container `app` gets the environment variable `LEDGER_MODE` from
   `ledger-config`, and finds the password from `ledger-db` in the file
   `/etc/ledger/db/password`, mounted read only.

5. No plain-text password is left anywhere in the Pod template.

6. All 3 replicas are ready on the final Pod template.
