import { type Accessor, createEffect, onCleanup } from "solid-js";

/**
 * Closes a popover on Escape, which returns focus to its toggle, on a press or focus outside it,
 * when one of its links is followed, and when focus leaves for an app's frame.
 */
export function dismissOn(
	open: Accessor<boolean>,
	close: () => void,
	parts: { root: () => HTMLElement | undefined; toggle: () => HTMLElement | undefined },
): void {
	const outside = (event: Event) => {
		if (event.target instanceof Node && parts.root()?.contains(event.target) !== true) close();
	};
	const onEscape = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return;
		event.stopPropagation();
		close();
		parts.toggle()?.focus();
	};
	const followed = (event: Event) => {
		if (event.target instanceof Element && event.target.closest("a") !== null) close();
	};
	// A press inside an app's frame reaches no listener here: the page only loses focus to it.
	const leftForFrame = () => {
		if (document.activeElement instanceof HTMLIFrameElement) close();
	};
	createEffect(() => {
		if (!open()) return;
		const root = parts.root();
		document.addEventListener("pointerdown", outside);
		document.addEventListener("focusin", outside);
		window.addEventListener("blur", leftForFrame);
		root?.addEventListener("keydown", onEscape);
		root?.addEventListener("click", followed);
		onCleanup(() => {
			document.removeEventListener("pointerdown", outside);
			document.removeEventListener("focusin", outside);
			window.removeEventListener("blur", leftForFrame);
			root?.removeEventListener("keydown", onEscape);
			root?.removeEventListener("click", followed);
		});
	});
}
