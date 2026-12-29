import type { LevelResult } from "../api";
import { percentOf } from "./resultsModel";
import { strings } from "../strings";

// Below this many percentage points a difference between two levels says little:
// one task more or less moves a level by about as much.
const GAP = 20;

interface LevelBreakdownProps {
  levels?: LevelResult[];
}

// Reads the shape rather than the ranking, so the rows stay in tier order: the
// useful signal is whether the score falls away as the tasks get longer.
export function LevelBreakdown({ levels }: LevelBreakdownProps) {
  const rows = (levels ?? []).filter((l) => l.total > 0);
  if (rows.length < 2) return null;

  const scored = rows.map((l) => ({ ...l, percent: percentOf(l.earned, l.total) }));
  const first = scored[0];
  const last = scored[scored.length - 1];
  const weakest = scored.reduce((low, l) => (l.percent < low.percent ? l : low));
  const best = Math.max(...scored.map((l) => l.percent));

  let verdict: string = strings.score.levelFlat;
  if (last.percent === weakest.percent && first.percent - last.percent >= GAP) {
    verdict = strings.score.levelSlump;
  } else if (best - weakest.percent >= GAP) {
    verdict = strings.score.levelUneven(weakest.level);
  }

  return (
    <section className="domain-breakdown level-breakdown">
      <h2>{strings.score.levelTitle}</h2>
      <p className="domain-hint">{strings.score.levelHint}</p>
      <ul className="domain-rows">
        {scored.map((l) => (
          <li key={l.level} className="domain-row">
            <div className="domain-row-head">
              <span className="domain-name">
                {strings.score.levelNames[l.level] ?? l.level}
              </span>
              <span className="domain-figure">{strings.score.percentValue(l.percent)}</span>
            </div>

            <span className="domain-bar" aria-hidden="true">
              <span className="domain-bar-fill" style={{ width: `${l.percent}%` }} />
            </span>
            <span className="domain-meta">
              {strings.score.levelMeta(l.questionCount, l.earned, l.total)}
            </span>
          </li>
        ))}
      </ul>
      <p className="domain-hint level-verdict">{verdict}</p>
    </section>
  );
}
