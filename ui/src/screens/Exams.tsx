import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import {
  getCatalog,
  startControlSwitch,
  type BankEntry,
  type CatalogExam,
  type ControlActionResponse,
  type BanksResponse,
  type SessionKind,
} from "../api";
import { Async } from "../components/Async";
import { CodeText } from "../components/CodeText";
import { CertMark, hasCertMark } from "../components/CertMark";
import { Dialog } from "../components/Dialog";
import { useDesktopGate } from "../components/DesktopRequired";
import { ErrorDetails } from "../components/ErrorDetails";
import { pathStatus, theoryPractice } from "../lib/attemptHistory";
import { useHostedDeployment } from "../lib/deployment";
import { formatDuration } from "../lib/format";
import { COURSE_URL, projectLinks } from "../lib/project";
import { navigate } from "../lib/useHashRoute";
import { useAsync } from "../lib/useAsync";
import { strings } from "../strings";

function engineTint(bank: BankEntry): string {
  if (!bank.available) return "soon";
  return bank.examType === "mcq" ? "mcq" : "hands-on";
}

function formatName(bank: BankEntry): string {
  if (theoryPractice(bank)) return strings.exams.formatTheory;
  if (bank.examType === "mcq") return strings.exams.formatMcq;
  if (bank.examType === "hands-on") return strings.exams.formatPractical;
  return strings.exams.formatUnknown;
}

function examHeading(bank: BankEntry): string {
  return bank.certification || bank.title;
}

function examSubtitle(bank: BankEntry): string {
  return strings.exams.certNames[bank.certification ?? ""] ?? bank.title;
}

function examStats(bank: BankEntry): [string, ReactNode][] {
  const stats: [string, ReactNode][] = [];
  if (bank.durationSeconds) {
    stats.push([strings.exams.durationLabel, formatDuration(bank.durationSeconds)]);
  }
  if (bank.questionCount) {
    const pooled = (bank.poolCount ?? 0) > bank.questionCount;
    const label =
      bank.examType === "mcq" ? strings.exams.questionsLabel : strings.exams.tasksLabel;
    stats.push([
      pooled ? strings.exams.drawnFrom(label, bank.poolCount ?? 0) : label,
      bank.questionCount,
    ]);
  }
  if (bank.passingScore) {
    stats.push([strings.exams.passingLabel, `${bank.passingScore}%`]);
  }
  return stats;
}

function ExamAvatar({ bank }: { bank: BankEntry }) {
  if (!bank.certification) return null;
  return (
    <span className="exam-avatar" aria-hidden="true">
      <CertMark certification={bank.certification} />
      {!hasCertMark(bank.certification) && bank.certification}
    </span>
  );
}

function ExamAttempts({ exam }: { exam: CatalogExam }) {
  const { progress } = exam;
  const label = progress.passed && !theoryPractice(exam)
    ? strings.exams.bestPassed(progress.counted)
    : progress.counted > 0
      ? strings.exams.bestLabel(progress.counted)
      : strings.exams.bestDrills(progress.attempts);
  const best = progress.bestPercent;

  return (
    <div className="exam-attempts">
      <div className="exam-attempts-head">
        <span>{label}</span>
        <span className="exam-attempts-figure">
          {best === undefined ? strings.exams.bestNoScore : `${Math.round(best)}%`}
        </span>
      </div>

      <span className="exam-attempts-bar" aria-hidden="true" data-passed={progress.passed && !theoryPractice(exam)}>
        <span className="exam-attempts-fill" style={{ width: `${best ?? 0}%` }} />
      </span>
    </div>
  );
}

interface ExamCardProps {
  bank: CatalogExam;

  loaded: boolean;
  onChoose: () => void;
  onLoad: () => void;
}

function ExamCard({ bank, loaded, onChoose, onLoad }: ExamCardProps) {
  return (
    <li>
      <article
        className="exam-card"
        data-engine={engineTint(bank)}
        data-loaded={loaded ? "" : undefined}
      >
        <div className="exam-card-head">
          <ExamAvatar bank={bank} />
          <div className="exam-card-name">
            <div className="exam-card-title">
              <h2>{examHeading(bank)}</h2>
              <span className="exam-format">{formatName(bank)}</span>
            </div>
            <p>{examSubtitle(bank)}</p>
          </div>
          {loaded && <span className="exam-badge exam-badge-loaded">{strings.exams.loaded}</span>}
        </div>

        <dl className="exam-stats">
          {examStats(bank).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        {bank.progress.attempts > 0 ? (
          <ExamAttempts exam={bank} />
        ) : (
          bank.description && <p className="exam-desc">{bank.description}</p>
        )}

        <div className="exam-card-actions">
          {loaded ? (
            <button type="button" className="btn btn-primary" onClick={onChoose}>
              {strings.exams.choose}
            </button>
          ) : (
            <button type="button" className="btn" onClick={onLoad}>
              {strings.exams.load(examHeading(bank), bank.examType === "mcq")}
            </button>
          )}
        </div>
      </article>
    </li>
  );
}

function SoonCard({ bank, badge }: { bank: BankEntry; badge?: string }) {
  return (
    <li>
      <article className="exam-card exam-card-soon" data-engine="soon">
        <div className="exam-card-head">
          <ExamAvatar bank={bank} />
          <div className="exam-card-name">
            <h2>{examHeading(bank)}</h2>
            <p>{examSubtitle(bank)}</p>
          </div>
          <span className="exam-badge">
            {badge ?? (bank.comingSoon ? strings.exams.soon : strings.exams.unavailable)}
          </span>
        </div>

        {bank.note && <p className="exam-note">{bank.note}</p>}
      </article>
    </li>
  );
}

function seatFor(
  exams: CatalogExam[],
  seat: SessionKind | undefined,
  seatBank: string | undefined,
): { offered: CatalogExam[]; wrongSeat: Set<string> } {
  const wrongSeat = new Set<string>();
  if (!seat) return { offered: exams, wrongSeat };
  const offered = exams.map((bank) => {
    if (!bank.available) return bank;
    if (seatBank) {
      if (bank.id === seatBank) return bank;
      wrongSeat.add(bank.id);
      return {
        ...bank,
        available: false,
        comingSoon: false,
        note: strings.exams.otherExamNote,
      };
    }
    const needs = bank.examType === "mcq" ? "mcq" : "practical";
    if (needs === seat) return bank;
    wrongSeat.add(bank.id);
    return {
      ...bank,
      available: false,

      comingSoon: false,
      note: strings.exams.wrongSeatNote(
        needs === "mcq" ? strings.exams.formatMcq : strings.exams.formatPractical,
      ),
    };
  });
  return { offered, wrongSeat };
}

function deviceFor(exams: CatalogExam[], blocked: boolean): CatalogExam[] {
  if (!blocked) return exams;
  return exams.map((bank) => {
    if (!bank.available || bank.examType === "mcq") return bank;
    return {
      ...bank,
      available: false,

      comingSoon: false,
      note: strings.mobile.catalogNote,
    };
  });
}

interface ExamsProps {
  catalogVersion: number;

  seatKind?: SessionKind;

  seatBank?: string;

  onControlStart: (start: () => Promise<ControlActionResponse>) => void;

  onBanksLoaded: (banks: BanksResponse) => void;
}

export function Exams({
  catalogVersion,
  seatKind,
  seatBank,
  onControlStart,
  onBanksLoaded,
}: ExamsProps) {
  const [confirm, setConfirm] = useState<CatalogExam | null>(null);
  const [switching, setSwitching] = useState(false);

  const pendingMode = useRef<string | null>(null);

  const blocked = useDesktopGate() === "blocked";
  const hosted = useHostedDeployment();

  const catalogState = useAsync((signal) => getCatalog(signal), [catalogVersion]);
  const active = catalogState.data?.active;
  const catalog = catalogState.data;

  useEffect(() => {
    if (catalog) onBanksLoaded({ active: catalog.active, banks: catalog.exams });
  }, [catalog, onBanksLoaded]);

  useEffect(() => {
    if (!pendingMode.current || active !== pendingMode.current) return;
    const target = pendingMode.current;
    pendingMode.current = null;
    navigate(`/exams/${target}/mode`);
  }, [active]);

  const chooseMode = (bank: CatalogExam) => navigate(`/exams/${bank.id}/mode`);

  const handleConfirm = () => {
    if (!confirm) return;
    const bank = confirm;
    setSwitching(true);
    onControlStart(async () => {
      try {
        const result = await startControlSwitch(bank.id);
        if (result.ok) {
          setConfirm(null);
          pendingMode.current = bank.id;
        }
        return result;
      } finally {
        setSwitching(false);
      }
    });
  };

  return (
    <div className="page exams-screen">
      <Async
        state={catalogState}
        loading={
          <>
            <h1 className="sr-only">{strings.exams.title}</h1>
            <p className="page-loading">{strings.app.working}</p>
          </>
        }
        error={(message, reload) => (
          <div className="catalog-error" role="alert">
            <h1 className="catalog-error-title">{strings.exams.catalogErrorTitle}</h1>
            <p className="catalog-error-body">
              {strings.exams.catalogErrorBody(hosted)}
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
          const { offered, wrongSeat } = seatFor(loaded.exams, seatKind, seatBank);
          const shown = deviceFor(offered, blocked);
          const live = shown.filter((b) => b.available);
          const soon = shown.filter((b) => !b.available);
          const buildable = loaded.exams.filter((b) => b.available && !theoryPractice(b)).length;
          const comingSoon = loaded.exams.length - buildable;
          return (
            <>
              <header className="page-head">
                <div>
                  <h1>{strings.exams.title}</h1>
                  <p className="page-lead">{strings.exams.lead}</p>
                </div>
                {loaded.exams.length > 0 && (
                  <div className="coverage">
                    <div className="coverage-figure">
                      <span className="coverage-label">{strings.exams.coverageLabel}</span>
                      <span className="coverage-value">
                        {strings.exams.coverage(
                          Math.min(loaded.summary.passedCount, buildable),
                          buildable,
                        )}
                      </span>
                      {comingSoon > 0 && (
                        <span className="coverage-note">
                          {strings.exams.coverageSoon(comingSoon)}
                        </span>
                      )}
                    </div>

                    <span className="coverage-bar" aria-hidden="true">
                      {loaded.exams.map((b) => (
                        <span key={b.id} data-state={pathStatus(b)} />
                      ))}
                    </span>
                  </div>
                )}
              </header>

              {loaded.exams.length === 0 && (
                <p className="page-empty">
                  <CodeText text={strings.exams.empty(hosted)} />
                </p>
              )}

              {live.length > 0 && (
                <ul className="exam-grid" aria-label={strings.exams.liveListLabel}>
                  {live.map((b) => (
                    <ExamCard
                      key={b.id}
                      bank={b}
                      loaded={b.id === loaded.active}
                      onChoose={() => chooseMode(b)}
                      onLoad={() => setConfirm(b)}
                    />
                  ))}
                </ul>
              )}

              {soon.length > 0 && (
                <ul className="exam-grid exam-grid-soon" aria-label={strings.exams.soonListLabel}>
                  {soon.map((b) => (
                    <SoonCard
                      key={b.id}
                      bank={b}
                      badge={wrongSeat.has(b.id) ? strings.exams.wrongSeat : undefined}
                    />
                  ))}
                </ul>
              )}

              <div className="page-footer">
                <p className="page-footer-by">
                  {strings.info.authorFooter}{" "}
                  <a
                    className="page-footer-link"
                    href={strings.info.authorUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {strings.info.authorName}
                  </a>
                </p>
                <p>
                  {projectLinks(COURSE_URL).map((link, index) => (
                    <Fragment key={link.id}>
                      {index > 0 ? " · " : null}
                      <a
                        className="page-footer-link"
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {link.label}
                      </a>
                    </Fragment>
                  ))}
                </p>
                <p>{strings.info.footerLine}</p>
              </div>
            </>
          );
        }}
      </Async>

      {confirm && (
        <Dialog
          title={
            active
              ? strings.lobby.switchConfirmTitle(examHeading(confirm))
              : strings.lobby.buildConfirmTitle(examHeading(confirm))
          }
          onClose={() => setConfirm(null)}
        >

          <p>
            {confirm.examType === "mcq"
              ? active
                ? strings.lobby.switchConfirmBodyMcq
                : strings.lobby.buildConfirmBodyMcq
              : active
                ? strings.lobby.switchConfirmBody
                : strings.lobby.buildConfirmBody}
          </p>
          <div className="confirm-actions">
            <button className="btn" onClick={() => setConfirm(null)} disabled={switching}>
              {strings.lobby.cancel}
            </button>
            <button className="btn btn-primary" onClick={handleConfirm} disabled={switching}>

              {switching
                ? strings.control.starting
                : active
                  ? strings.lobby.switchConfirm(examHeading(confirm))
                  : strings.lobby.buildConfirm(examHeading(confirm))}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
