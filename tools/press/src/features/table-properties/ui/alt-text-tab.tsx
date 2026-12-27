import { createUniqueId } from "solid-js";
import { t } from "../../../text.ts";
import type { TabProps } from "../state.ts";

/** What the table shows, for people who cannot see it. */
export function AltTextTab(props: TabProps) {
	const hint = createUniqueId();
	return (
		<>
			<label class="field">
				{t("table-properties.text-title")}
				<input
					type="text"
					value={props.shown.title}
					onInput={(event) => props.onType({ title: event.currentTarget.value })}
				/>
			</label>
			<label class="field">
				{t("table-properties.description")}
				<textarea
					rows={5}
					aria-describedby={hint}
					value={props.shown.description}
					onInput={(event) => props.onType({ description: event.currentTarget.value })}
				/>
			</label>
			<p id={hint}>{t("table-properties.text-hint")}</p>
		</>
	);
}
