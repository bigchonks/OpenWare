import { type JSX, Show } from "solid-js";
import type { Clip, Track } from "../../../model/project.ts";
import { t } from "../../../text.ts";
import { finishRenaming, isRenaming } from "../state.ts";
import "./clip-title.css";

type KeyEvent = KeyboardEvent & { currentTarget: HTMLInputElement };

/** Enter keeps the typed name and Escape cancels. */
function onKeyDown(event: KeyEvent): void {
	if (event.key === "Enter") finishRenaming(event.currentTarget.value);
	if (event.key === "Escape") finishRenaming();
}

/** What a clip's title bar shows: its name and `children`, such as its Clip menu, or a Clip name textbox while renaming. */
export function ClipTitle(props: { track: Track; clip: Clip; children: JSX.Element }) {
	const focus = (input: HTMLInputElement) =>
		queueMicrotask(() => {
			input.focus();
			input.select();
		});
	return (
		<Show
			when={isRenaming(props.track, props.clip)}
			fallback={
				<>
					<span class="clip-title__name">{props.clip.name}</span>
					{props.children}
				</>
			}
		>
			<input
				class="clip-title__input"
				aria-label={t("Clip name")}
				value={props.clip.name}
				ref={focus}
				onKeyDown={onKeyDown}
				onBlur={(event) => finishRenaming(event.currentTarget.value)}
			/>
		</Show>
	);
}
