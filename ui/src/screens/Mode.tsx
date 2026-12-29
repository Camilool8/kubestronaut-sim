import { useEffect, useMemo, useState } from "react";
import {
  getCatalog,
  getExam,
  getSession,
  startControlReset,
  startControlSwitch,
  startSession,
  type BanksResponse,
  type CatalogExam,
  type ControlActionResponse,
  type ExamInfo,
  type ExamMode,
  type SessionMode,
  type SessionSnapshot,
  type StartOptions,
} from "../api";
import { languageName } from "../lib/language";
import { Async } from "../components/Async";
import { DesktopRequired, useDesktopGate } from "../components/DesktopRequired";
import { ErrorDetails } from "../components/ErrorDetails";
import { ExamIntro, markIntroSeen } from "../components/ExamIntro";
import { ExamTips } from "../components/ExamTips";
import { Icon } from "../components/Icon";
import { parseDomainsParam, theoryPractice } from "../lib/attemptHistory";
import { useHostedDeployment } from "../lib/deployment";
import { formatDuration } from "../lib/format";
import { navigate, useRoute } from "../lib/useHashRoute";
import { useAsync } from "../lib/useAsync";
import { strings } from "../strings";

const DEFAULT_MODES: ExamMode[] = [
  {
    id: "training",
    durationSeconds: 0,
    untimed: true,
    helpAllowed: true,
    gradesPerTask: true,
    recorded: false,
    recommended: false,
  },
  {
    id: "speed",
    durationSeconds: 3600,
    untimed: false,
    helpAllowed: false,
    gradesPerTask: false,
    recorded: true,
    recommended: true,
  },
  {
    id: "exam",
    durationSeconds: 7200,
    untimed: false,
    helpAllowed: false,
    gradesPerTask: false,
    recorded: true,
    recommended: false,
  },
];

function Capability({ on, label }: { on: boolean; label: string }) {
  return (
    <li className={on ? "mode-cap mode-cap-on" : "mode-cap"}>
      <Icon name={on ? "check" : "cross"} />
      <span className="sr-only">{on ? strings.mode.capYes : strings.mode.capNo}</span>
      {label}
    </li>
  );
}

interface ModeCardProps {
  mode: ExamMode;

  fullSeconds: number;
  starting: boolean;
  disabled: boolean;

  filtered: boolean;
  theory: boolean;
  onStart: () => void;
}

function ModeCard({ mode, fullSeconds, starting, disabled, filtered, theory, onStart }: ModeCardProps) {
  const copy = strings.modes[mode.id];
  const span = formatDuration(mode.durationSeconds);
  const shortened = !mode.untimed && fullSeconds > 0 && mode.durationSeconds < fullSeconds;

  return (
    <li>
      <article className={mode.recommended ? "mode-card mode-card-on" : "mode-card"}>
        <div className="mode-card-body">
          <div className="mode-card-head">
            <h2>{copy.label}</h2>
            <span className="mode-badge">{copy.badge}</span>
          </div>

          <p className="mode-clock">
            {mode.untimed ? strings.mode.untimed : formatDuration(mode.durationSeconds)}

            {shortened && (
              <span className="mode-clock-full">
                {strings.mode.fullClock(formatDuration(fullSeconds))}
              </span>
            )}
          </p>

          <p className="mode-blurb">{theory ? strings.mode.theoryBlurb[mode.id](span) : copy.blurb(span)}</p>

          <ul className="mode-caps" aria-label={strings.mode.capListLabel}>
            <Capability on={mode.helpAllowed} label={strings.mode.capHelp} />
            <Capability on={mode.gradesPerTask} label={strings.mode.capGrade} />
            <Capability on={mode.recorded} label={strings.mode.capRecorded} />
          </ul>

          {mode.recommended && <p className="mode-recommended">{strings.mode.recommended}</p>}
        </div>

        <button
          type="button"
          className={mode.recommended ? "btn btn-primary mode-start" : "btn mode-start"}
          onClick={onStart}
          disabled={disabled || starting}
        >
          {starting
            ? strings.mode.starting
            : filtered
              ? strings.mode.startFiltered(copy.label)
              : strings.mode.start(copy.label)}
        </button>
      </article>
    </li>
  );
}

function DrawTags({ exam, pooled }: { exam: ExamInfo; pooled: boolean }) {
  const counts = new Map<string, number>();
  for (const q of exam.questions) {
    const domain = q.domain || strings.score.domainUnknown;
    counts.set(domain, (counts.get(domain) ?? 0) + 1);
  }
  const domains = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (domains.length === 0) return null;

  return (
    <div className="draw-panel-domains">
      <h3>{pooled ? strings.mode.domainsPool : strings.mode.domainsExam}</h3>
      <ul>
        {domains.map(([name, n]) => (
          <li key={name}>
            {name}
            <span className="domain-count">{n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface DrawPanelProps {
  exam: ExamInfo;

  selected: string[];
  onSelect: (domains: string[]) => void;
}

function DrawPanel({ exam, selected, onSelect }: DrawPanelProps) {
  const domains = exam.domains ?? [];
  const chosen = new Set(selected);

  const pool = exam.questions.length;
  const declared = exam.questionCount || pool;
  const pooled = pool > declared;

  const inScope = selected.length
    ? domains
        .filter((d) => chosen.has(d.name))
        .reduce((sum, d) => sum + d.questionCount, 0)
    : pool;
  const drawn = Math.min(declared, inScope);

  const toggle = (name: string) => {
    onSelect(chosen.has(name) ? selected.filter((d) => d !== name) : [...selected, name]);
  };

  return (
    <section className="draw-panel">
      <div className="draw-panel-lead">
        <h2>{strings.mode.drawTitle}</h2>
        <p>
          {selected.length > 0
            ? strings.mode.drawNarrowed(drawn, pool, selected.length)
            : pooled
              ? exam.levelMixed
                ? strings.mode.drawPooledMixed(drawn, pool)
                : strings.mode.drawPooled(drawn, pool)
              : strings.mode.drawAll(drawn)}
        </p>
      </div>

      {domains.length === 0 ? (
        <DrawTags exam={exam} pooled={pooled} />
      ) : (
        <div className="draw-panel-domains">
          <h3>{strings.mode.chipsTitle}</h3>

          <div className="draw-chips" role="group" aria-label={strings.mode.chipsLabel}>

            <button
              type="button"
              className="draw-chip"
              aria-pressed={selected.length === 0}
              onClick={() => onSelect([])}
            >
              <Icon name="check" className="draw-chip-mark" />
              {strings.mode.allDomains}
            </button>
            {domains.map((d) => (
              <button
                key={d.name}
                type="button"
                className="draw-chip"
                aria-pressed={chosen.has(d.name)}
                onClick={() => toggle(d.name)}
              >

                <Icon name="check" className="draw-chip-mark" />
                {d.name}
                <span className="domain-count">{d.questionCount}</span>
              </button>
            ))}
          </div>

          {selected.length > 0 && (
            <p className="draw-note">
              {strings.mode.filteredNote(selected.length, domains.length)}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

interface LanguagePanelProps {
  exam: ExamInfo;
  selected: string;
  onSelect: (lang: string) => void;
}

// One pill per language the bank ships, the bank's own first and pressed
// by default. It sits above the mode cards on purpose: the language is
// the first thing a candidate decides, it is fixed once the clock starts,
// and a control below the fold is one they discover after pressing Start.
function LanguagePanel({ exam, selected, onSelect }: LanguagePanelProps) {
  const base = exam.language ?? "en";
  const languages = [base, ...(exam.translations ?? [])];
  if (languages.length < 2) return null;

  return (
    <section className="lang-panel" aria-labelledby="lang-panel-title">
      <div className="lang-panel-lead">
        <h2 id="lang-panel-title">{strings.mode.languageTitle}</h2>
        <p>{strings.mode.languageNote}</p>
      </div>
      <div className="lang-chips" role="group" aria-label={strings.mode.languageLabel}>
        {languages.map((code) => (
          <button
            key={code}
            type="button"
            className="lang-chip"
            lang={code}
            aria-pressed={selected === code}
            onClick={() => onSelect(code)}
          >
            {languageName(code)}
          </button>
        ))}
      </div>
    </section>
  );
}

interface NotLoadedProps {
  bank: CatalogExam;
  replacesAnother: boolean;
  keepsTopic: boolean;
  busy: boolean;
  onControlStart: (start: () => Promise<ControlActionResponse>) => Promise<void>;
}

// A link to this screen can arrive before its exam does: the course's
// checkpoints and the weakest-domains list both name an exam and a topic.
// Loading it from here keeps the address, and so the topic, for when it opens.
function NotLoaded({ bank, replacesAnother, keepsTopic, busy, onControlStart }: NotLoadedProps) {
  const [loading, setLoading] = useState(false);
  const name = bank.certification || bank.title;
  const isMcq = bank.examType === "mcq";
  const { lobby } = strings;

  const load = async () => {
    setLoading(true);
    try {
      await onControlStart(() => startControlSwitch(bank.id));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <header className="page-head page-head-stacked">
        <h1>{strings.mode.notLoadedTitle(name)}</h1>
        <p className="page-lead">
          {replacesAnother
            ? isMcq
              ? lobby.switchConfirmBodyMcq
              : lobby.switchConfirmBody
            : isMcq
              ? strings.mode.notLoadedBuildMcq
              : strings.mode.notLoadedBuild}
        </p>
        {keepsTopic && <p className="page-lead">{strings.mode.notLoadedTopic}</p>}
      </header>
      <div className="mode-load-actions">
        <button type="button" className="btn btn-primary" onClick={load} disabled={loading || busy}>
          {loading
            ? strings.control.starting
            : replacesAnother
              ? lobby.switchConfirm(name)
              : lobby.buildConfirm(name)}
        </button>
        <button type="button" className="btn" onClick={() => navigate("/exams")}>
          {strings.mode.allExams}
        </button>
      </div>
    </>
  );
}

interface ModeProps {
  bankId: string;
  catalogVersion: number;

  /** An exam is being loaded or reset already. */
  busy?: boolean;
  onControlStart: (start: () => Promise<ControlActionResponse>) => Promise<void>;
  onBanksLoaded?: (banks: BanksResponse) => void;
  onSessionChange: (session: SessionSnapshot) => void;

  /** Called when a start answers 202: the attempt is drawn but not yet begun. */
  onPreparing?: () => void;
}

export function Mode({
  bankId,
  catalogVersion,
  busy = false,
  onControlStart,
  onBanksLoaded,
  onSessionChange,
  onPreparing,
}: ModeProps) {
  const [starting, setStarting] = useState<SessionMode | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  // The cluster holds another attempt's questions until it is rebuilt. Kept as
  // the catalogue version it was said at: a finished rebuild moves that on.
  const [rebuildNeededAt, setRebuildNeededAt] = useState<number | null>(null);
  const needsRebuild = rebuildNeededAt === catalogVersion;
  const [introOpen, setIntroOpen] = useState(false);
  const [tipsOpen, setTipsOpen] = useState(false);

  const hosted = useHostedDeployment();
  const examState = useAsync((signal) => getExam(signal), [catalogVersion]);
  const exam = examState.data;
  const isMcq = exam?.examType === "mcq";

  const query = useRoute().query;
  const queryKey = query.toString();
  const presetDomains = useMemo(
    () => parseDomainsParam(new URLSearchParams(queryKey)),
    [queryKey],
  );
  const [picked, setPicked] = useState<string[] | null>(null);
  const [language, setLanguage] = useState<string | null>(null);

  const gateBlocked = useDesktopGate() === "blocked";
  const blocked = gateBlocked && !isMcq;

  // Only a settled answer counts: after a switch, the old exam is still held
  // here until the new one arrives.
  const wrongExam =
    examState.status === "success" && exam !== null && exam.name !== bankId;

  // The server only describes the exam it has loaded. When that is not this
  // one, the catalog says whether this one can be loaded instead. A hosted
  // seat is given its exam and cannot change it.
  const missing = !hosted && (wrongExam || examState.status === "error");
  const catalogState = useAsync(
    async (signal) => ({ version: catalogVersion, catalog: await getCatalog(signal) }),
    [catalogVersion],
    { enabled: missing, background: true },
  );
  const catalog =
    catalogState.status === "success" && catalogState.data?.version === catalogVersion
      ? catalogState.data.catalog
      : null;
  useEffect(() => {
    if (catalog) onBanksLoaded?.({ active: catalog.active, banks: catalog.exams });
  }, [catalog, onBanksLoaded]);

  const lookingUp = missing && !catalog && catalogState.status !== "error";
  const loadable =
    missing && catalog && catalog.active !== bankId
      ? catalog.exams.find((e) => e.id === bankId && e.available)
      : undefined;

  const leave = !lookingUp && !loadable && (wrongExam || (missing && !!catalog && catalog.active !== bankId));
  useEffect(() => {
    if (leave) navigate("/exams", { replace: true });
  }, [leave]);

  const handleStart = async (mode: Exclude<SessionMode, "">, domains: string[], lang?: string) => {
    setStarting(mode);
    setStartError(null);
    setRebuildNeededAt(null);
    try {
      const options: StartOptions = { mode };
      if (domains.length > 0) options.domains = domains;
      if (lang) options.language = lang;
      const result = await startSession(options.domains || options.language ? options : mode);

      if (result.ok && "session" in result) {
        onSessionChange(result.session);
        return;
      }

      if (result.ok) {
        // A pooled bank answers 202 and seeds the drawn tasks in the
        // background. Wake the control poll, and leave `starting` set: the
        // attempt has not begun, and clearing it here re-enabled every mode
        // button while the cluster was still being prepared. App takes over
        // and swaps in the preparing screen.
        onPreparing?.();
        onSessionChange(await getSession());
        return;
      }

      // A refused start used to be swallowed. Say why, and still resync: a 409
      // can mean the attempt is already running somewhere else, and the fresh
      // snapshot is what moves this tab onto it.
      setStartError(result.error);
      if (result.code === "environment_needs_reset") setRebuildNeededAt(catalogVersion);
      setStarting(null);
      onSessionChange(await getSession());
    } catch (err) {
      setStartError(String(err));
      setStarting(null);
    }
  };

  if (lookingUp) {
    return (
      <div className="page mode-screen">
        <h1 className="sr-only">{strings.mode.title}</h1>
        <p className="page-loading">{strings.app.working}</p>
      </div>
    );
  }

  if (loadable && !(gateBlocked && loadable.examType !== "mcq")) {
    return (
      <div className="page mode-screen">
        <NotLoaded
          bank={loadable}
          replacesAnother={!!catalog?.active}
          keepsTopic={presetDomains.length > 0}
          busy={busy}
          onControlStart={onControlStart}
        />
      </div>
    );
  }

  if (loadable) {
    return (
      <div className="page mode-screen">
        <DesktopRequired verdict="blocked" />
      </div>
    );
  }

  return (
    <div className="page mode-screen">
      <header className="page-head page-head-stacked">
        <h1>{strings.mode.title}</h1>
        <p className="page-lead">{strings.mode.lead}</p>
      </header>

      <Async
        state={examState}
        loading={<p className="page-loading">{strings.app.working}</p>}
        error={(message, reload) => (
          <div className="catalog-error" role="alert">
            <p className="catalog-error-body">
              {strings.mode.examFailed(hosted)}
              {!hosted && <> <code>{strings.app.composeStatus}</code></>}
            </p>
            <ErrorDetails detail={message} />
            <button type="button" className="btn" onClick={reload}>
              {strings.exams.catalogRetry}
            </button>
          </div>
        )}
      >
        {(loaded) => {
          if (loaded.name !== bankId) {
            return (
              <p className="page-loading">{leave ? strings.mode.wrongExam : strings.app.working}</p>
            );
          }

          if (blocked) {
            return <DesktopRequired verdict="blocked" headingLevel={2} />;
          }
          const modes = loaded.modes?.length ? loaded.modes : DEFAULT_MODES;
          const fullSeconds =
            modes.find((m) => m.id === "exam")?.durationSeconds ?? loaded.durationSeconds;

          const available = new Set((loaded.domains ?? []).map((d) => d.name));
          const selected = (picked ?? presetDomains).filter((d) => available.has(d));

          // A translation is sent only when one was picked; the bank's own
          // language is the server's default and needs no field.
          const base = loaded.language ?? "en";
          const chosenLanguage = language && language !== base && (loaded.translations ?? []).includes(language)
            ? language
            : undefined;

          // Only a pooled hands-on bank seeds at start; everything else is
          // already sitting on the cluster and begins the moment it is pressed.
          const seeds = !isMcq && loaded.questions.length > (loaded.questionCount || 0);
          const drawn = Math.min(loaded.questionCount || 0, loaded.questions.length);

          return (
            <>
              <LanguagePanel exam={loaded} selected={chosenLanguage ?? base} onSelect={setLanguage} />

              <ul className="mode-grid">
                {modes.map((m) => (
                  <ModeCard
                    key={m.id}
                    mode={m}
                    fullSeconds={fullSeconds}
                    starting={starting === m.id}
                    disabled={starting !== null && starting !== m.id}
                    filtered={selected.length > 0}
                    theory={exam !== null && theoryPractice(exam)}
                    onStart={() => handleStart(m.id, selected, chosenLanguage)}
                  />
                ))}
              </ul>

              {seeds && <p className="mode-seed-notice">{strings.mode.seedNotice(drawn)}</p>}

              {startError && (needsRebuild || rebuildNeededAt === null) && (
                <p className="error-text">{startError}</p>
              )}
              {needsRebuild && (
                <div className="mode-load-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void onControlStart(startControlReset)}
                    disabled={busy}
                  >
                    {strings.mode.rebuild}
                  </button>
                </div>
              )}

              <DrawPanel exam={loaded} selected={selected} onSelect={setPicked} />

              <div className="mode-fine">
                <ul className="page-tips">
                  {(isMcq ? strings.mode.tipsMcq : strings.mode.tips).map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                  <li>{strings.mode.tipTimer}</li>
                </ul>

                <div className="mode-fine-actions">

                  {!isMcq && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        markIntroSeen();
                        setIntroOpen(true);
                      }}
                    >
                      {strings.intro.open}
                    </button>
                  )}

                  {loaded.hasTips && (
                    <button type="button" className="btn" onClick={() => setTipsOpen(true)}>
                      {strings.tips.open}
                    </button>
                  )}
                </div>
              </div>
            </>
          );
        }}
      </Async>

      {introOpen && (
        <ExamIntro
          onClose={() => setIntroOpen(false)}
          durationSeconds={exam?.durationSeconds}
        />
      )}

      {tipsOpen && <ExamTips onClose={() => setTipsOpen(false)} />}
    </div>
  );
}
