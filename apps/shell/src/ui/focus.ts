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

/** Focuses a control, or a heading or region, which takes focus only from script. */
function focusTarget(target: HTMLElement): void {
	// A control keeps its place in the tab order.
	if (target.tabIndex < 0 && !target.hasAttribute("tabindex"))
		target.setAttribute("tabindex", "-1");
	target.focus();
}

/**
 * After an action removes a row, focus goes to the same control of the row now in its place, else
 * of the row before it, else to `fallback`, instead of falling back to the page. `controls` selects
 * that control in every row and `index` is the removed row's position among them.
 */
export function focusAfterRemoval(controls: string, index: number, fallback: string): void {
	requestAnimationFrame(() => {
		const remaining = document.querySelectorAll<HTMLElement>(controls);
		const target =
			remaining[index] ?? remaining[index - 1] ?? document.querySelector<HTMLElement>(fallback);
		if (target !== null) focusTarget(target);
	});
}

/**
 * After new content replaces the control that had focus, focus goes to what holds that content
 * instead of falling back to the page: the tab panel around `place`, else the heading of the
 * section around it, else the page content.
 */
export function focusAfterReplacement(place: Element | null): void {
	requestAnimationFrame(() => {
		if (!focusLost()) return;
		const region = place?.closest<HTMLElement>("[role=tabpanel], section[aria-labelledby]") ?? null;
		const target =
			region?.getAttribute("role") === "tabpanel"
				? region
				: document.getElementById(region?.getAttribute("aria-labelledby") ?? "");
		if (target?.isConnected) focusTarget(target);
		else focusContent();
	});
}

/** Returns focus to `opener` if it is still on the page, otherwise to the page content. */
export function restoreFocus(opener: Element | null): void {
	if (!focusLost()) return;
	if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected)
		opener.focus();
	if (focusLost()) focusContent();
}
