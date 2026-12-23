/** Gives the document the keyboard focus, so that typing goes on in it, without scrolling to it. */
export function focusDocument(): void {
	document
		.querySelector<HTMLElement>("[role='textbox'][aria-multiline='true']")
		?.focus({ preventScroll: true });
}
