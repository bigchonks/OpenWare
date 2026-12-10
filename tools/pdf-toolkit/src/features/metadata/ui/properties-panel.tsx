import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Show } from "solid-js";
import { documentName } from "../../../model/document.ts";
import { t } from "../../../text.ts";
import { author, title } from "../state.ts";
import "./properties-panel.css";

/** The document's title and author, in the side panel; editing one runs metadata.set. */
export function PropertiesPanel(props: { session: HeadlessSession }) {
	const set = (args: Record<string, string>) => void props.session.run("metadata.set", args);
	return (
		<section class="properties" aria-labelledby="properties-heading">
			<h2 id="properties-heading">{t("properties.heading")}</h2>
			<Show when={documentName() !== null} fallback={<p>{t("panel.no-document")}</p>}>
				<label class="properties__field">
					{t("properties.title")}
					<input
						type="text"
						value={title()}
						onInput={(event) => set({ title: event.currentTarget.value })}
					/>
				</label>
				<label class="properties__field">
					{t("properties.author")}
					<input
						type="text"
						value={author()}
						onInput={(event) => set({ author: event.currentTarget.value })}
					/>
				</label>
			</Show>
		</section>
	);
}
