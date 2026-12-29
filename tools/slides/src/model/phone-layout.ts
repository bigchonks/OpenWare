import { createSignal, onCleanup, onMount, type Setter } from "solid-js";

/** A phone held upright, and one held either way, as the stylesheets write them too. */
const UPRIGHT = "(width < 720px) and (height >= 480px)";
const PHONE = "(width < 720px), (height < 480px)";

/** Whether the window is that of a phone held upright, where the thumbnails are a row below the slide. */
const [isUprightPhone, setUprightPhone] = createSignal(false);
/** Whether the window is that of a phone. */
const [isPhone, setPhone] = createSignal(false);

export { isUprightPhone };

/** The room left free on each side of a page in the slide editor, in pixels: little on a phone, which has none to spare. */
export function pageMargin(): number {
	return isPhone() ? 8 : 24;
}

/** Notes whether the window matches a media query, now and as it changes. Gives what stops it. */
function followQuery(query: string, set: Setter<boolean>): () => void {
	const media = window.matchMedia(query);
	const note = () => set(media.matches);
	note();
	media.addEventListener("change", note);
	return () => media.removeEventListener("change", note);
}

/** Follows the shape of the window for as long as the component calling this is shown. */
export function watchPhoneLayout(): void {
	onMount(() => {
		onCleanup(followQuery(UPRIGHT, setUprightPhone));
		onCleanup(followQuery(PHONE, setPhone));
	});
}
