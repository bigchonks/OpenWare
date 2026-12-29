/** The index that a key goes to in a list of `count`, or undefined where the key moves nowhere. */
export function indexAfterKey(key: string, at: number, count: number): number | undefined {
	const last = count - 1;
	const targets = new Map([
		["ArrowDown", Math.min(last, at + 1)],
		["ArrowUp", Math.max(0, at - 1)],
		["Home", 0],
		["End", last],
	]);
	return count === 0 ? undefined : targets.get(key);
}
