import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createUniqueId, onMount } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import { TaskPane } from "../../../shared/ui/task-pane.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { closeAltTextPane, describedObject, paneControls } from "../state.ts";
import "./alt-text-pane.css";

/** The Alt Text pane of the side panel: what the selected object shows, for people who cannot see it. It has the focus as it opens. */
export function AltTextPane(props: { session: HeadlessSession; state: CommandState }) {
	const id = createUniqueId();
	let pane: HTMLElement | undefined;
	let box: HTMLTextAreaElement | undefined;
	const object = createMemo(describedObject);
	const controls = createMemo(() => paneControls(props.session, props.state));
	onMount(() => (box?.disabled ? pane : box)?.focus());
	return (
		<TaskPane
			class="alt-text-pane"
			title={t("alt-text.title")}
			closeName={t("alt-text.close")}
			onReady={(made) => {
				pane = made;
			}}
			onClose={() => closeAltTextPane(props.session)}
		>
			<p id={`${id}-hint`} class="alt-text-pane__hint">
				{object() === undefined ? t("alt-text.select-one") : t("alt-text.hint")}
			</p>
			<label class="alt-text-pane__description">
				{t("alt-text.description")}
				<textarea
					ref={box}
					rows={5}
					aria-describedby={`${id}-hint`}
					value={object()?.altText ?? ""}
					disabled={controls().takesNoText}
					onInput={(event) => controls().describe(event.currentTarget.value)}
				/>
			</label>
			<div class="alt-text-pane__decorative">
				<TickBox
					label={t("alt-text.decorative")}
					checked={object()?.isDecorative ?? false}
					disabled={controls().takesNoMark}
					onChange={(on) => controls().decorate(on)}
				/>
			</div>
		</TaskPane>
	);
}
