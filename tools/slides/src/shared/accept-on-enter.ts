/** Makes the answer to a key pressed in a dialog, where Enter in a field accepts what it holds. The tool's frame lets no form submit, so a dialog needs one. */
export function acceptOnEnter(accept: () => void): (event: KeyboardEvent) => void {
	return (event) => {
		if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
		// Else the browser goes on to press the button that opened the dialog, which gets the focus back.
		event.preventDefault();
		accept();
	};
}
