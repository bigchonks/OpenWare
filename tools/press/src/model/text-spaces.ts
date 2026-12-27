/** The sides of a box, each of which has a distance from the text. */
export const TEXT_SIDES = ["top", "bottom", "left", "right"] as const;

/** The space between text and border on each side, in points. */
export type FromText = Readonly<Record<(typeof TEXT_SIDES)[number], number>>;

/** The most points between text and border. */
export const MOST_FROM_TEXT = 31;

/** The space between text and border where nothing says another. */
export const USUAL_FROM_TEXT: FromText = { top: 1, bottom: 1, left: 4, right: 4 };
