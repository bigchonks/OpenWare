const KEYS: Readonly<Record<string, "previous" | "next">> = {
	ArrowLeft: "previous",
	PageUp: "previous",
	ArrowRight: "next",
	PageDown: "next",
};

/** The screen that a key pressed in Read Mode goes to, or undefined for keys that turn no screen. */
export function screenKey(keys: string): "previous" | "next" | undefined {
	return Object.hasOwn(KEYS, keys) ? KEYS[keys] : undefined;
}
