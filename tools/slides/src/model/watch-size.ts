import { onCleanup, onMount } from "solid-js";

/** Tells `answer` an element's size changed, and once as it is first shown, for as long as the component calling this is shown. */
export function watchSize(
	target: () => HTMLElement | undefined,
	answer: (element: HTMLElement) => void,
): void {
	onMount(() => {
		const element = target();
		if (element === undefined) return;
		const observer = new ResizeObserver(() => answer(element));
		observer.observe(element);
		onCleanup(() => observer.disconnect());
	});
}
