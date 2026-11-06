/** True when nothing has focus, as happens after the focused control is removed. */
export function focusLost(): boolean {
	return document.activeElement === null || document.activeElement === document.body;
}

function focusFrame(frame: HTMLIFrameElement): boolean {
	if (frame.closest("[inert]") !== null) return false;
	frame.focus();
	// WebKit does not move focus into a frame from another origin this way, but the frame's window can.
	if (document.activeElement !== frame) frame.contentWindow?.focus();
	return document.activeElement === frame;
}

/**
 * Moves focus into the open app, or to the main region when the page hosts no app or the app is
 * still starting. Used when the control that had focus goes away.
 */
export function focusContent(): void {
	const frame = document.querySelector<HTMLIFrameElement>("main iframe[data-tool]");
	if (frame !== null && focusFrame(frame)) return;
	const main = document.getElementById("content");
	if (main === null) return;
	if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
	main.focus({ preventScroll: true });
}

/** Returns focus to `opener` if it is still on the page, otherwise to the page content. */
export function restoreFocus(opener: Element | null): void {
	if (!focusLost()) return;
	if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected)
		opener.focus();
	if (focusLost()) focusContent();
}
