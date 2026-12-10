import { For, Show } from "solid-js";
import { type Label, project, type Track } from "../../../model/project.ts";
import { t } from "../../../text.ts";
import { isEditing, labelName, startDragging, startEditing, stopEditing } from "../state.ts";
import "./label-track-view.css";

type KeyEvent = KeyboardEvent & { currentTarget: HTMLInputElement };

const percent = (seconds: number) =>
	`${(seconds / (project.view.end - project.view.start || 1)) * 100}%`;

function LabelText(props: { text: string }) {
	const onKeyDown = (event: KeyEvent) => {
		if (event.key === "Enter") stopEditing(event.currentTarget.value);
		else if (event.key === "Escape") stopEditing();
	};
	return (
		<input
			class="label-view__text"
			aria-label={t("Label text")}
			value={props.text}
			ref={(input) => queueMicrotask(() => input.focus())}
			onKeyDown={onKeyDown}
			onBlur={(event) => stopEditing(event.currentTarget.value)}
		/>
	);
}

function LabelView(props: { track: Track; label: Label; index: number }) {
	const edge = (which: "start" | "end") => (
		<div
			class={`label-view__edge label-view__edge--${which}`}
			aria-hidden="true"
			onPointerDown={(event) => startDragging(event, props.track, props.index, which)}
		/>
	);
	return (
		<fieldset
			class="label-view"
			aria-label={labelName(props.label)}
			style={{
				left: percent(props.label.start - project.view.start),
				width: percent(props.label.end - props.label.start),
			}}
		>
			{edge("start")}
			<Show when={props.label.end > props.label.start}>{edge("end")}</Show>
			<Show
				when={isEditing(props.track, props.index)}
				fallback={
					<button
						type="button"
						class="quiet label-view__text"
						title={t("Label text")}
						onClick={() => startEditing(props.track, props.index)}
					>
						{props.label.text}
					</button>
				}
			>
				<LabelText text={props.label.text} />
			</Show>
		</fieldset>
	);
}

/** A press between labels selects time on the track below. */
export function LabelTrackView(props: { track: Track }) {
	return (
		<div class="label-track">
			<For each={props.track.labels}>
				{(label, index) => <LabelView track={props.track} label={label} index={index()} />}
			</For>
		</div>
	);
}
