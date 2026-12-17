import { createRoot, createSignal } from "solid-js";

const STORAGE_KEY = "openware.sidebar";
/** Below this width the sidebar opens over the app instead of beside it. */
export const NARROW_QUERY = "(max-width: 899.98px)";

function stored(): string | null {
	try {
		return localStorage.getItem(STORAGE_KEY);
	} catch {
		return null;
	}
}

/**
 * The workspace's sidebar. On a wide window it sits beside the app, open unless the person closed
 * it, and the choice is kept in this browser. On a narrow one it opens over the app and closes
 * again when a session or page is chosen.
 */
export const sidebar = createRoot(() => {
	const query = typeof matchMedia === "function" ? matchMedia(NARROW_QUERY) : undefined;
	const [narrow, setNarrow] = createSignal(query?.matches ?? false);
	query?.addEventListener("change", (event) => setNarrow(event.matches));
	const [docked, setDocked] = createSignal(stored() !== "closed");
	const [overlaid, setOverlaid] = createSignal(false);

	function setOpen(open: boolean): void {
		if (narrow()) {
			setOverlaid(open);
			return;
		}
		setDocked(open);
		try {
			localStorage.setItem(STORAGE_KEY, open ? "open" : "closed");
		} catch {
			// Private windows and full storage keep the choice for this page only.
		}
	}

	return {
		narrow,
		open: () => (narrow() ? overlaid() : docked()),
		setOpen,
		/** After a session or page is chosen: a sidebar over the app gets out of the way. */
		chosen(): void {
			if (narrow()) setOverlaid(false);
		},
	};
});
