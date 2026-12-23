import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { For } from "solid-js";
import { type EditingMode, mode } from "../../../model/document.ts";
import { t } from "../../../text.ts";
import { MODES } from "../state.ts";

/** Chooses whether the document can be changed or only looked at. */
export function ModeSelect(props: { session: HeadlessSession }) {
	const names = (): Record<EditingMode, string> => ({
		Editing: t("mode.editing"),
		Viewing: t("mode.viewing"),
	});
	return (
		<select
			aria-label={t("mode.label")}
			value={mode()}
			onChange={(event) =>
				void props.session.run("tracking.mode", { mode: event.currentTarget.value })
			}
		>
			<For each={MODES}>{(each) => <option value={each}>{names()[each]}</option>}</For>
		</select>
	);
}
