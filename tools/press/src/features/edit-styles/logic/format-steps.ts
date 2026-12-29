/** The lengths of a paragraph that the buttons step, in points. */
interface SteppedLengths {
	readonly before: number;
	readonly after: number;
	readonly left: number;
}

/** How far a press moves the space round a paragraph and its left indent, in points. */
const SPACE_STEP = 6;
const INDENT_STEP = 36;
const MOST = 1584;

/** A length after a step, which stops at none and at the most there can be. */
function stepped(length: number, step: number): number {
	const least = Math.min(length, 0);
	return Math.min(MOST, Math.max(least, length + step));
}

/** The settings that the buttons for more and for less space, and for more and for less indent, give a paragraph. */
export function formatSteps({ before, after, left }: SteppedLengths) {
	const spaced = (step: number) => ({
		before: stepped(before, step),
		after: stepped(after, step),
	});
	return {
		moreSpace: spaced(SPACE_STEP),
		lessSpace: spaced(-SPACE_STEP),
		moreIndent: { left: stepped(left, INDENT_STEP) },
		lessIndent: { left: stepped(left, -INDENT_STEP) },
	};
}
