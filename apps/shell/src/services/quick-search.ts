import { createRoot, createSignal } from "solid-js";

/** Whether the quick search dialog is open. Any control may open it; the dialog closes itself. */
export const quickSearch = createRoot(() => {
	const [open, setOpen] = createSignal(false);
	return {
		open,
		show: () => setOpen(true),
		hide: () => setOpen(false),
	};
});

/** The keys that open quick search, as the visitor's keyboard labels them. */
export function shortcutLabel(platform: string): string {
	return /mac|iphone|ipad/i.test(platform) ? "⌘K" : "Ctrl K";
}

/** Ctrl+K, or Command+K on a Mac, without other modifiers. */
export function isShortcut(event: KeyboardEvent): boolean {
	return (
		event.key.toLowerCase() === "k" &&
		(event.ctrlKey || event.metaKey) &&
		!event.altKey &&
		!event.shiftKey
	);
}
