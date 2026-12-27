import { batch, createSignal } from "solid-js";

/** Whether the points of the selected shape's outline are being edited. It lasts until something else is selected. */
const [pointMode, setMode] = createSignal(false);
/** The points made Corner Points since, by their places in the outline. Their handles may still lie in one line, and move on their own. */
const [cornerPoints, setCornerPoints] = createSignal<ReadonlySet<number>>(new Set());

export { cornerPoints, pointMode, setCornerPoints };

/** Starts or ends editing points, which forgets what was known of the ones before. */
export function setPointMode(isOn: boolean): void {
	batch(() => {
		setMode(isOn);
		setCornerPoints(new Set<number>());
	});
}
