const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/** The page that a key moves the focus to from `current`, or undefined when the key does not
 * move it. */
export function nextFocus(
	keys: readonly string[],
	current: string,
	key: string,
): string | undefined {
	if (key === "Home") return keys[0];
	if (key === "End") return keys.at(-1);
	const step = STEPS[key];
	if (step === undefined) return undefined;
	const at = keys.indexOf(current);
	return keys[Math.min(Math.max(at + step, 0), keys.length - 1)];
}
