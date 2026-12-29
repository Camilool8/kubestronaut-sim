import type { QuestionResult } from "../api";
import { Icon } from "./Icon";
import { InlineCode, Markdown } from "./Markdown";
import { shownOptions } from "../lib/optionOrder";
import { strings } from "../strings";

export function McqAnswerReview({ question }: { question: QuestionResult }) {
  const selected = new Set(question.selected ?? []);
  const correct = new Set(question.correct ?? []);
  const options = shownOptions(question.options, question.optionOrder);
  const letters = (picked: Set<number>) =>
    options.filter((o) => picked.has(o.index)).map((o) => o.letter).join(", ");

  return (
    <div className="mcq-review">
      {question.prompt && (
        <div className="mcq-review-prompt" lang={question.language}>
          <Markdown copyable={false} headingLevel={3}>
            {question.prompt}
          </Markdown>
        </div>
      )}
      <p className="mcq-review-summary">
        <span className="mcq-review-label">{strings.mcq.yourAnswer}:</span>{" "}
        {selected.size > 0 ? letters(selected) : strings.mcq.notAnswered}
        {" · "}
        <span className="mcq-review-label">{strings.mcq.correctAnswer}:</span>{" "}
        {letters(correct)}
      </p>
      <ul className="mcq-review-options">
        {options.map(({ index, letter, text }) => {
          const isCorrect = correct.has(index);
          const isSelected = selected.has(index);
          let state = "";
          let icon: "check" | "cross" | null = null;
          let label: string | null = null;
          if (isCorrect && isSelected) {
            state = " mcq-review-correct";
            icon = "check";
            label = strings.mcq.optionCorrectSelected;
          } else if (isCorrect) {
            state = " mcq-review-missed";
            icon = "check";
            label = strings.mcq.optionCorrectMissed;
          } else if (isSelected) {
            state = " mcq-review-wrong";
            icon = "cross";
            label = strings.mcq.optionWrongSelected;
          }
          return (
            <li key={index} className={`mcq-review-option${state}`}>
              <span className="mcq-option-letter" aria-hidden="true">
                {letter}
              </span>
              <span className="mcq-option-text" lang={question.language}>
                <span className="sr-only">{letter}. </span>
                <InlineCode text={text} />
              </span>
              {icon && (
                <span className="mcq-review-state">
                  <Icon name={icon} />
                  {label}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
