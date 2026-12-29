# KCNA Mock Exam bank

97 original multiple-choice questions, of which 60 are drawn at random
for each attempt (`spec.examLength`), in the shape of the real KCNA
exam: 60 questions, 90 minutes, 75% to pass, single-answer and select-all-that-apply
items, every question tagged to a curriculum domain. Domain weights are
enforced on every draw, not just on the pool as a whole (`exam.Draw`
stratifies the sample so it always lands within the official blueprint:
Kubernetes Fundamentals 44%, Container Orchestration 28%, Cloud Native
Application Delivery 16%, Cloud Native Architecture 12% — the
post-November-2025 domains).

Every question was written for this project. Nothing here reproduces
content from the actual exam (which is confidential under the Linux
Foundation's exam terms) or from any commercial question bank.

The domain taxonomy, weights, and competency list come from the
[CNCF curriculum repository](https://github.com/cncf/curriculum)
(`KCNA_Curriculum.pdf`), used under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). KCNA and
Kubernetes are trademarks of their respective owners; this project is
not affiliated with or endorsed by the CNCF or the Linux Foundation —
see the note in the lobby.

Authoring rules for this bank live in
[docs/bank-spec.md](../../docs/bank-spec.md) and are enforced offline by
`tests/bank-mcq.sh`.
