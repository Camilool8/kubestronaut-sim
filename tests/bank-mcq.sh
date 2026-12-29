#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

python3 - "$@" <<'PY'
import glob, hashlib, json, os, re, sys

TOLERANCE = 2.0
MIN_SOLUTION = 200
MIN_OPTIONS, MAX_OPTIONS = 3, 6

Q_RE = re.compile(
    r"-\s+id:\s*(?P<id>\S+)\s*\n"
    r"(?:\s+title:\s*.+\n)?"
    r"\s+domain:\s*(?P<domain>.+?)\s*\n"
    r"(?:\s+weight:\s*(?P<weight>\d+)\s*\n)?"
    r"\s+multi:\s*(?P<multi>true|false)\s*\n"
    r"\s+options:\s*\n"
    r"(?P<options>(?:[ \t]+-[ \t].*\n)+)"
    r"\s+correct:\s*\[(?P<correct>[^\]\n]*)\]\s*$",
    re.M,
)

failures = []

def fail(bank, msg):
    failures.append(f"{bank}: {msg}")

def domain_weights(text):
    """Parse the spec.domainWeights block: `  Name: 20` lines under a
    `domainWeights:` key, ending at the next key at its own indentation
    or shallower. Same parser as tests/bank-weights.sh."""
    m = re.search(r"^(\s*)domainWeights:\s*$", text, re.M)
    if not m:
        return None
    indent = len(m.group(1))
    out = {}
    for line in text[m.end():].splitlines():
        if not line.strip():
            continue
        cur = len(line) - len(line.lstrip())
        if cur <= indent:
            break
        em = re.match(r"\s*(.+?):\s*(\d+)\s*$", line)
        if em:
            out[em.group(1).strip()] = int(em.group(2))
    return out or None

def exam_length(text):
    """Parse spec.examLength: N, or None when absent."""
    m = re.search(r"^\s*examLength:\s*(\d+)\s*$", text, re.M)
    return int(m.group(1)) if m else None

def domain_targets(weights, order, n):
    """Largest-remainder rounding of n across order's domains, in the
    ratios weights declares — the exact algorithm exam.Draw uses
    (facilitator/internal/exam/exam.go), so this gate checks pool depth
    against the same numbers a real draw will ask for."""
    raw = {d: weights[d] * n / 100 for d in order}
    targets = {d: int(raw[d]) for d in order}
    leftover = n - sum(targets.values())
    remainders = sorted(order, key=lambda d: (-(raw[d] - targets[d]), order.index(d)))
    for d in remainders[:leftover]:
        targets[d] += 1
    return targets

def parse_options(block):
    """Each option is one `- scalar` line, optionally quoted. A line
    that is not that shape (multi-line scalar, nested map) returns None
    so the caller fails the question rather than miscounting."""
    out = []
    for line in block.splitlines():
        m = re.match(r"[ \t]+-[ \t]+(\S.*?)\s*$", line)
        if m is None:
            return None
        val = m.group(1)
        if len(val) >= 2 and val[0] == val[-1] and val[0] in "\"'":
            val = val[1:-1]
        elif re.search(r":(\s|$)", val):
            return None
        if not val.strip():
            return None
        out.append(val)
    return out

def parse_correct(raw):
    raw = raw.strip()
    if not raw:
        return []
    try:
        return [int(x) for x in raw.split(",")]
    except ValueError:
        return None

for exam_path in sorted(glob.glob("banks/*/exam.yaml")):
    bank_dir = os.path.dirname(exam_path)
    bank = os.path.basename(bank_dir)
    text = open(exam_path, encoding="utf-8").read()

    if not re.search(r"^\s*examType:\s*mcq\s*$", text, re.M):
        print(f"{bank}: hands-on — covered by tests/bank-weights.sh")
        continue

    questions = [m.groupdict() for m in Q_RE.finditer(text)]
    on_disk = sorted(
        os.path.basename(p) for p in glob.glob(os.path.join(bank_dir, "q*"))
        if os.path.isdir(p)
    )

    declared = sorted(q["id"] for q in questions)
    if declared != on_disk:
        only_yaml = sorted(set(declared) - set(on_disk))
        only_disk = sorted(set(on_disk) - set(declared))
        detail = []
        if only_yaml:
            detail.append(f"in exam.yaml but not on disk: {', '.join(only_yaml)}")
        if only_disk:
            detail.append(f"on disk but not in exam.yaml: {', '.join(only_disk)}")
        if not detail:
            detail.append(f"parsed {len(declared)} questions, found {len(on_disk)} directories")
        fail(bank, "; ".join(detail))
        continue

    for root, dirs, files in os.walk(bank_dir):
        for d in sorted(dirs):
            if d in ("validate.d", "files"):
                rel = os.path.relpath(os.path.join(root, d), bank_dir)
                fail(bank, f"{rel}/ exists — an mcq bank has no {d}/")
        if "setup.sh" in files:
            rel = os.path.relpath(os.path.join(root, "setup.sh"), bank_dir)
            fail(bank, f"{rel} exists — mcq questions have no setup")

    points = {}
    for q in questions:
        qid = q["id"]
        qdir = os.path.join(bank_dir, qid)
        points[qid] = int(q["weight"]) if q["weight"] else 1

        qmd = os.path.join(qdir, "question.md")
        if not os.path.isfile(qmd) or not open(qmd, encoding="utf-8").read().strip():
            fail(bank, f"{qid}/question.md is missing or empty")

        smd = os.path.join(qdir, "solution.md")
        if not os.path.isfile(smd):
            fail(bank, f"{qid}/solution.md is missing")
        else:
            sol = open(smd, encoding="utf-8").read().strip()
            if len(sol) < MIN_SOLUTION:
                fail(bank, f"{qid}/solution.md is {len(sol)} characters — the "
                           f"contract is an explanation, minimum {MIN_SOLUTION}")

        opts = parse_options(q["options"])
        if opts is None:
            fail(bank, f"{qid} has a malformed options block "
                       f"(each option must be one `- scalar` line)")
            continue
        n = len(opts)
        if not (MIN_OPTIONS <= n <= MAX_OPTIONS):
            fail(bank, f"{qid} has {n} options, want {MIN_OPTIONS}-{MAX_OPTIONS}")

        correct = parse_correct(q["correct"])
        if correct is None or not correct:
            fail(bank, f"{qid} has a malformed or empty correct list")
            continue
        if any(i < 0 or i >= n for i in correct):
            fail(bank, f"{qid} correct list {correct} is out of range for {n} options")
            continue
        if sorted(set(correct)) != correct:
            fail(bank, f"{qid} correct list {correct} must be unique and sorted ascending")
        if q["multi"] == "false" and len(correct) != 1:
            fail(bank, f"{qid} is single-answer but lists {len(correct)} correct indices")
        if q["multi"] == "true" and not (2 <= len(correct) <= n - 1):
            fail(bank, f"{qid} is multi but lists {len(correct)} correct indices, "
                       f"want 2..{n - 1}")

    # Translations: spec.translations names the languages every question
    # ships an i18n/<lang>.md for, in three sections, with exactly as many
    # options as exam.yaml — the answer key is shared, so the order is too.
    # A file for a language the bank does not declare is cruft nothing
    # serves, and fails the same way an undeclared question directory does.
    lm = re.search(r"^\s*language:\s*(\S+)\s*$", text, re.M)
    base_lang = lm.group(1) if lm else "en"
    tm = re.search(r"^\s*translations:\s*\[([^\]]*)\]\s*$", text, re.M)
    translations = [t.strip() for t in tm.group(1).split(",") if t.strip()] if tm else []
    if not re.match(r"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$", base_lang):
        fail(bank, f"spec.language {base_lang!r} is not a language code")
    for lang in translations:
        if not re.match(r"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$", lang):
            fail(bank, f"spec.translations entry {lang!r} is not a language code")
    if len(set(translations)) != len(translations) or base_lang in translations:
        fail(bank, f"spec.translations repeats a language or lists the base language {base_lang}")

    SECTION_RE = re.compile(r"^##\s+(Question|Options|Solution)\s*$", re.M | re.I)
    DIGEST_RE = re.compile(r"^<!--\s*options-digest:\s*([0-9a-f]{12})\s*-->\s*$", re.M)

    def scalar(val):
        """The value exam.yaml's reader hands the facilitator: a double-
        quoted scalar unescaped, a single-quoted one with '' folded."""
        if len(val) >= 2 and val[0] == val[-1] == '"':
            try:
                return json.loads(val)
            except ValueError:
                return val[1:-1]
        if len(val) >= 2 and val[0] == val[-1] == "'":
            return val[1:-1].replace("''", "'")
        return val

    def options_digest(raw_options):
        return hashlib.sha256("\n".join(scalar(o) for o in raw_options).encode("utf-8")).hexdigest()[:12]

    for q in questions:
        qid = q["id"]
        qdir = os.path.join(bank_dir, qid)
        opts = parse_options(q["options"]) or []
        i18n_dir = os.path.join(qdir, "i18n")
        on_disk_langs = sorted(
            f[:-3] for f in os.listdir(i18n_dir) if f.endswith(".md")
        ) if os.path.isdir(i18n_dir) else []
        for extra in sorted(set(on_disk_langs) - set(translations)):
            fail(bank, f"{qid}/i18n/{extra}.md exists but spec.translations does not list {extra}")
        for lang in translations:
            path = os.path.join(i18n_dir, lang + ".md")
            if not os.path.isfile(path):
                fail(bank, f"{qid}/i18n/{lang}.md is missing — spec.translations promises every question in {lang}")
                continue
            body = open(path, encoding="utf-8").read().replace("\r\n", "\n")
            heads = [m.group(1).lower() for m in SECTION_RE.finditer(body)]
            if heads.count("question") != 1 or heads.count("solution") != 1 or heads.count("options") != 1:
                fail(bank, f"{qid}/i18n/{lang}.md must have one `## Question`, one `## Options` and one `## Solution`")
                continue
            parts = {}
            locs = list(SECTION_RE.finditer(body))
            for i, m in enumerate(locs):
                end = locs[i + 1].start() if i + 1 < len(locs) else len(body)
                parts[m.group(1).lower()] = body[m.end():end].strip()
            if not parts["question"]:
                fail(bank, f"{qid}/i18n/{lang}.md has an empty `## Question`")
            lines = [l.strip() for l in parts["options"].splitlines() if l.strip()]
            if any(not l.startswith("- ") for l in lines):
                fail(bank, f"{qid}/i18n/{lang}.md: `## Options` must be one `- option` per line")
            elif len(lines) != len(opts):
                fail(bank, f"{qid}/i18n/{lang}.md has {len(lines)} options, exam.yaml has {len(opts)}")
            else:
                # The translation says which option list it was made from
                # (text and order); any option the translator left in the
                # original language must not have moved. Both mirror the
                # facilitator's load-time checks in exam/i18n.go.
                want = options_digest([m.group(1) for m in re.finditer(r"[ \t]+-[ \t]+(\S.*?)\s*$", q["options"], re.M)])
                dm = DIGEST_RE.search(body)
                if dm is None:
                    fail(bank, f"{qid}/i18n/{lang}.md has no `<!-- options-digest: {want} -->` line")
                elif dm.group(1) != want:
                    fail(bank, f"{qid}/i18n/{lang}.md was made from a different option list "
                               f"(digest {dm.group(1)}, exam.yaml is now {want}); redo the translation")
                base = {scalar(o): i for i, o in enumerate(
                    m.group(1) for m in re.finditer(r"[ \t]+-[ \t]+(\S.*?)\s*$", q["options"], re.M))}
                for i, l in enumerate(lines):
                    o = l[2:].strip()
                    if o in base and base[o] != i:
                        fail(bank, f"{qid}/i18n/{lang}.md lists {o!r} at position {i + 1}, exam.yaml has it "
                                   f"at {base[o] + 1}; the option order is exam.yaml's in every language")
            if len(parts["solution"]) < MIN_SOLUTION:
                fail(bank, f"{qid}/i18n/{lang}.md: `## Solution` is {len(parts['solution'])} characters, "
                           f"minimum {MIN_SOLUTION}")

    # The solution contract: after the paragraph on the correct answer, a
    # "Why the other(s) ... wrong" section with one bullet per distractor
    # that bolds the option's text verbatim, so a candidate who picked it
    # finds their own choice named and refuted. The length floor above
    # cannot tell an explanation from a paragraph that only repeats why
    # the key is right; this can.
    WHY_RE = re.compile(r"(?m)^Why the other")
    for q in questions:
        qid = q["id"]
        opts = parse_options(q["options"]) or []
        correct = set(parse_correct(q["correct"]))
        sol_path = os.path.join(bank_dir, qid, "solution.md")
        if not os.path.isfile(sol_path):
            continue
        sol = open(sol_path, encoding="utf-8").read()
        m = WHY_RE.search(sol)
        if m is None:
            fail(bank, f"{qid}/solution.md has no `Why the others are wrong` section — "
                       f"a candidate who picked a distractor must find it named and refuted")
            continue
        tail = sol[m.start():]
        for i, opt in enumerate(opts):
            if i in correct:
                continue
            otext = scalar(opt)
            if f"**{otext}**" not in tail:
                fail(bank, f"{qid}/solution.md: no bullet bolds distractor {otext!r} verbatim "
                           f"under the `Why the others are wrong` section")

    singles = [q for q in questions if q["multi"] == "false"]
    counts = {}
    for q in singles:
        c = parse_correct(q["correct"])
        if c and len(c) == 1:
            counts[c[0]] = counts.get(c[0], 0) + 1
    for idx in sorted(counts):
        if counts[idx] * 2 > len(singles):
            fail(bank, f"option index {idx} is the answer to {counts[idx]} of "
                       f"{len(singles)} single-answer questions — degenerate key")

    # Nor may its length give it away. By chance the answer is the longest of
    # four options one time in four; the first two banks were at two in three,
    # where picking the longest option was close to a passing score.
    longest = []
    for q in singles:
        opts, c = parse_options(q["options"]) or [], parse_correct(q["correct"])
        if c and len(c) == 1 and c[0] < len(opts):
            size = [len(scalar(o)) for o in opts]
            key = size.pop(c[0])
            if key > max(size, default=0):
                longest.append(q["id"])
    if len(singles) >= 20 and len(longest) * 3 > len(singles):
        fail(bank, f"the answer is the longest option in {len(longest)} of {len(singles)} "
                   f"single-answer questions, want a third at most: {' '.join(longest)}")

    weights = domain_weights(text)
    grand = sum(points.values())
    if weights is None:
        fail(bank, "spec.domainWeights is missing — an mcq bank must declare "
                   "its curriculum split")
        print(f"{bank}: {len(questions)} questions, {grand} points "
              f"(no spec.domainWeights)")
        continue
    if sum(weights.values()) != 100:
        fail(bank, f"spec.domainWeights sums to {sum(weights.values())}, want 100")

    by_domain = {}
    for q in questions:
        by_domain.setdefault(q["domain"], 0)
        by_domain[q["domain"]] += points[q["id"]]

    unknown = set(by_domain) - set(weights)
    missing = set(weights) - set(by_domain)
    for d in sorted(unknown):
        fail(bank, f"domain {d!r} has questions but no spec.domainWeights entry")
    for d in sorted(missing):
        fail(bank, f"spec.domainWeights lists {d!r} but no question uses it")

    n = exam_length(text)
    pooled = n is not None and n < len(questions)
    print(f"{bank}: {len(questions)} questions, {grand} points"
          + (f", examLength {n}" if pooled else "")
          + (f", languages {base_lang}+{'/'.join(translations)}" if translations else ""))

    if pooled:
        domain_order = []
        pool_count = {}
        for q in questions:
            d = q["domain"]
            if d not in pool_count:
                domain_order.append(d)
            pool_count[d] = pool_count.get(d, 0) + 1
        targets = domain_targets(weights, domain_order, n)
        for d in domain_order:
            have, want = pool_count[d], targets[d]
            mark = "ok " if have >= want else "OFF"
            print(f"  [{mark}] pool {have:3d}  draw target {want:3d}  {d}")
            if have < want:
                fail(bank, f"{d} has {have} questions, but a {n}-question draw "
                           f"needs {want} — the pool is too shallow for this domain")
    else:
        for d in sorted(by_domain, key=lambda x: -by_domain[x]):
            got = by_domain[d] / grand * 100 if grand else 0
            want = weights.get(d)
            if want is None:
                continue
            drift = got - want
            mark = "ok " if abs(drift) <= TOLERANCE else "OFF"
            print(f"  [{mark}] {got:5.1f}%  target {want:2d}%  ({drift:+.1f})  {d}")
            if abs(drift) > TOLERANCE:
                fail(bank, f"{d} is {got:.1f}% of points, target {want}% "
                           f"(drift {drift:+.1f}pp, tolerance ±{TOLERANCE:g})")

if failures:
    print("\nBANK MCQ FAIL:", file=sys.stderr)
    for f in failures:
        print(f"  {f}", file=sys.stderr)
    sys.exit(1)

print("\nbank mcq OK")

PY
