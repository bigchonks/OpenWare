import { batch, createSignal } from "solid-js";

/** How often the document was shown as other people changed it. */
const [changesTaken, setChangesTaken] = createSignal(0);

let isShowing = false;

export { changesTaken };

/** Whether what is drawn now follows a change of other people's, which moves the cursor but scrolls nowhere. */
export function isTakingIn(): boolean {
	return isShowing;
}

/** Shows what other people changed, all at once. */
export function takingIn(show: () => void): void {
	isShowing = true;
	try {
		batch(() => {
			show();
			setChangesTaken((count) => count + 1);
		});
	} finally {
		isShowing = false;
	}
}
