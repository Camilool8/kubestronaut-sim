import { useSyncExternalStore } from "react";
import { useMediaQuery, NARROW_QUERY } from "../lib/useMediaQuery";
import { TOUCH_ONLY_QUERY } from "../lib/deviceCapability";
import { strings } from "../strings";

const OVERRIDE_KEY = "sim.desktopGateOverride";

export type GateVerdict =

  | "blocked"

  | "narrow"
  | "ok";

export function useDesktopGate(): GateVerdict {
  const narrow = useMediaQuery(NARROW_QUERY);
  const touchOnly = useMediaQuery(TOUCH_ONLY_QUERY);
  if (touchOnly) return "blocked";
  return narrow ? "narrow" : "ok";
}

export function gateOverridden(): boolean {
  return localStorage.getItem(OVERRIDE_KEY) === "1";
}

const overrideListeners = new Set<() => void>();

function subscribeOverride(listener: () => void) {
  overrideListeners.add(listener);
  return () => overrideListeners.delete(listener);
}

/** Re-renders the caller the moment "Continue anyway" is pressed. */
export function useGateOverridden(): boolean {
  return useSyncExternalStore(subscribeOverride, gateOverridden);
}

interface DesktopRequiredProps {
  verdict: GateVerdict;

  children?: React.ReactNode;

  headingLevel?: 1 | 2;

  /** Buttons that belong under the explanation rather than inside it. */
  actions?: React.ReactNode;
}

export function DesktopRequired({
  verdict,
  children,
  headingLevel = 1,
  actions,
}: DesktopRequiredProps) {
  const Heading = headingLevel === 2 ? "h2" : "h1";
  const continueAnyway = () => {
    localStorage.setItem(OVERRIDE_KEY, "1");
    for (const listener of overrideListeners) listener();
  };

  return (
    <div className="desktop-required">
      <div className="desktop-required-card">
        <Heading>{strings.mobile.title}</Heading>
        {children}
        <p>{strings.mobile.why}</p>
        <ul className="desktop-required-needs">
          {strings.mobile.requirements.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>

        {!children && <p className="desktop-required-still">{strings.mobile.stillAvailable}</p>}

        {verdict === "narrow" && (
          <button className="btn desktop-required-anyway" onClick={continueAnyway}>
            {strings.mobile.continueAnyway}
          </button>
        )}
        {actions}
      </div>
    </div>
  );
}
