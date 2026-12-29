import { strings } from "../strings";

/** The raw error, kept out of the way of the sentence that explains it. */
export function ErrorDetails({ detail }: { detail?: string | null }) {
  if (!detail) return null;
  return (
    <details className="error-details">
      <summary>{strings.app.details}</summary>
      <pre>{detail}</pre>
    </details>
  );
}
