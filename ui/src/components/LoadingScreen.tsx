import { strings } from "../strings";
import { ErrorDetails } from "./ErrorDetails";

export function LoadingScreen({ error }: { error?: string | null }) {
  return (
    <div className="loading-screen">
      <h1 className="sr-only">{strings.titles.app}</h1>
      <p role="status">{error ? strings.app.cannotReach : strings.app.loading}</p>
      <ErrorDetails detail={error} />
    </div>
  );
}
