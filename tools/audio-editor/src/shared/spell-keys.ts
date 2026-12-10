const MODIFIERS = ["Ctrl", "Alt", "Shift"];

function pressed(event: KeyboardEvent): string[] {
	const held = [event.ctrlKey || event.metaKey, event.altKey, event.shiftKey];
	return [...MODIFIERS.filter((_, i) => held[i]), event.key === " " ? "Space" : event.key];
}

/** A shortcut as the spec writes it: Ctrl, Alt, Shift in order, then the key (capitals). */
export function spellKeys(keys: string | KeyboardEvent): string {
	const parts = typeof keys === "string" ? keys.split(/\+(?=.)/) : pressed(keys);
	const key = parts.at(-1) ?? "";
	const modifiers = MODIFIERS.filter((modifier) => parts.slice(0, -1).includes(modifier));
	return [...modifiers, key.length === 1 ? key.toUpperCase() : key].join("+");
}
