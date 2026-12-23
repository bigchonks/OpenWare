import { createEffect, onCleanup } from "solid-js";

type Events = GlobalEventHandlersEventMap;

/** Answers an event of an element, or of the page, for as long as the component calling this is shown. */
export function listen<Type extends keyof Events>(
	target: () => Pick<HTMLElement, "addEventListener" | "removeEventListener"> | undefined,
	type: Type,
	answer: (event: Events[Type]) => void,
): void {
	createEffect(() => {
		const element = target();
		if (element === undefined) return;
		element.addEventListener(type, answer);
		onCleanup(() => element.removeEventListener(type, answer));
	});
}
