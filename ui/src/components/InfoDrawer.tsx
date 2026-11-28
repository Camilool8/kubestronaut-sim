import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { APP_VERSION, COURSE_URL, projectLinks } from "../lib/project";
import { useFocusTrap } from "../lib/useFocusTrap";
import { strings } from "../strings";

interface InfoDrawerProps {
  onClose: () => void;
}

export function InfoDrawer({ onClose }: InfoDrawerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(ref, onClose, true, { modal: true });

  const s = strings.info;

  return createPortal(
    <div className="drawer-overlay" onClick={onClose}>
      <div
        ref={ref}
        className="info-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <h2 id={titleId}>{s.title}</h2>
          <button className="btn drawer-close" onClick={onClose} aria-label={s.close}>
            ×
          </button>
        </div>

        <section>
          <h3>{s.scopeTitle}</h3>
          <p>{s.scopeBody}</p>
        </section>

        <section>
          <h3>{s.compareTitle}</h3>
          <div className="compare-table-scroll">
            <table className="compare-table">
            <thead>
              <tr>
                <th scope="col">{s.compareAspect}</th>
                <th scope="col">{s.compareHere}</th>
                <th scope="col">{s.compareReal}</th>
              </tr>
            </thead>
            <tbody>
              {s.compareRows.map((row) => (
                <tr key={row[0]}>
                  <th scope="row">{row[0]}</th>
                  <td data-label={s.compareHere}>{row[1]}</td>
                  <td data-label={s.compareReal}>{row[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <p className="drawer-note">{s.compareNote}</p>
        </section>

        <section>
          <h3>{s.disclaimerTitle}</h3>
          <p>{s.disclaimerBody}</p>
        </section>

        <section>
          <h3>{s.projectTitle}</h3>
          <ul className="project-links">
            {projectLinks(COURSE_URL).map((link) => (
              <li key={link.id}>
                <a href={link.href} target="_blank" rel="noopener noreferrer">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <p>{`${s.versionLabel} ${APP_VERSION}`}</p>
        </section>

        <section>
          <h3>{s.licensesTitle}</h3>
          <p className="drawer-credit">
            {s.authorCredit}{" "}
            <a href={s.authorUrl} target="_blank" rel="noopener noreferrer">
              {s.authorName}
            </a>
            .
          </p>
          <ul className="license-list">
            {s.licenses.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>,
    document.body,
  );
}
