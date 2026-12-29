**A fifth Pod is added first, and an old Pod goes only once it is available** is correct: `maxUnavailable: 0` means that the number of available Pods may not fall below 4 during the update. `maxSurge: 1` allows one Pod more than the 4 wanted. So the Deployment creates a fifth Pod, waits until it is available, removes an old one, and repeats. If the new Pods never become ready, the update stops there and the old Pods keep serving.

Why the others are wrong:

- **All 4 old Pods stop first, and then 4 new Pods start with the new image** — that is the `Recreate` strategy. Here `maxUnavailable: 0` forbids it.
- **4 new Pods start together, and all the traffic then moves to them at once** — `maxSurge: 1` allows only one extra Pod at a time. A switch of all the traffic at once is a blue-green release, which a Deployment does not do alone.
- **One old Pod is removed first, and then a new Pod takes its place on the node** — that would leave 3 available Pods for a while. It is what `maxUnavailable: 1` with `maxSurge: 0` does, and the new Pod can go to any node.
