import { onMount } from "solid-js";
import { listen } from "../../../model/listen.ts";
import { t } from "../../../text.ts";

/** How the typing of a name ends: with it accepted by Enter or by leaving the box, or given up. */
type Ending = "enter" | "leave" | "give-up";

/** The box to type an object's new name in, with the one it has selected. */
export function RenameBox(props: { name: string; onEnd: (typed: string, how: Ending) => void }) {
	let box: HTMLInputElement | undefined;
	onMount(() => {
		box?.focus();
		box?.select();
	});
	const endings: Readonly<Record<string, Ending>> = { Enter: "enter", Escape: "give-up" };
	// Heard at the box itself, so that no key typed in it reaches the shortcuts of the pane and the frame.
	listen(
		() => box,
		"keydown",
		(event) => {
			event.stopPropagation();
			const ending = endings[event.key];
			if (ending === undefined || event.isComposing) return;
			event.preventDefault();
			props.onEnd(box?.value ?? "", ending);
		},
	);
	return (
		<input
			ref={box}
			type="text"
			class="object-list__box"
			autocomplete="off"
			aria-label={t("selection-pane.name")}
			value={props.name}
			onBlur={(event) => props.onEnd(event.currentTarget.value, "leave")}
		/>
	);
}
