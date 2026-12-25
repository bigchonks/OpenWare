import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { For } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import { type EditingMode, mode } from "../../../model/document.ts";
import { t } from "../../../text.ts";
import { isModeFixed, MODES } from "../state.ts";

/** Chooses whether the document is changed, changed with a record of every change, or only looked at. */
export function ModeSelect(props: { session: HeadlessSession; state: CommandState }) {
	const names = (): Record<EditingMode, string> => ({
		Editing: t("mode.editing"),
		Reviewing: t("mode.reviewing"),
		Viewing: t("mode.viewing"),
	});
	return (
		<select
			aria-label={t("mode.label")}
			value={mode()}
			disabled={isModeFixed(props.state)}
			onChange={(event) =>
				void props.session.run("tracking.mode", { mode: event.currentTarget.value })
			}
		>
			<For each={MODES}>{(each) => <option value={each}>{names()[each]}</option>}</For>
		</select>
	);
}
