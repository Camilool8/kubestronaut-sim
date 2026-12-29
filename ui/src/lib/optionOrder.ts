const LETTERS = "ABCDEF";

/** An option as it is shown: its text, its letter, and the index it is stored under. */
export interface ShownOption {
  index: number;
  letter: string;
  text: string;
}

/**
 * The options in the order of this attempt. Answers and keys are indices into
 * `options`; only the place and the letter come from `order`. Without an order,
 * or with one that does not name every option once, the options stay as they are.
 */
export function shownOptions(options: string[] = [], order?: number[]): ShownOption[] {
  const fits =
    order?.length === options.length && options.every((_, index) => order.includes(index));
  return (fits ? order : options.map((_, index) => index)).map((index, place) => ({
    index,
    letter: LETTERS[place],
    text: options[index],
  }));
}
