import { type ComponentProps, createUniqueId, Match, Switch } from "solid-js";
import type { ParagraphTab } from "../../model/paragraph-dialog.ts";
import { t } from "../../text.ts";
import { BreaksTab } from "./breaks-tab.tsx";
import { DialogTabs } from "./dialog-tabs.tsx";
import { IndentsTab } from "./indents-tab.tsx";
import "./paragraph-tabs.css";

function dialogTabs() {
	return [
		{ key: "indents", label: t("paragraph.indents-tab") },
		{ key: "breaks", label: t("paragraph.breaks-tab") },
	] as const;
}

/** The two tabs of paragraph settings. */
export function ParagraphTabs(
	props: Pick<ComponentProps<typeof IndentsTab>, "settings" | "onChange"> & {
		/** The settings that cannot be set. */
		locked?: { readonly outlineLevel: boolean; readonly tightWrap: boolean };
		chosen: ParagraphTab;
		onChoose: (tab: ParagraphTab) => void;
	},
) {
	const id = createUniqueId();
	return (
		<div class="paragraph-tabs">
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("paragraph.title")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={dialogTabs()}
				chosen={props.chosen}
				onChoose={props.onChoose}
			/>
			<div
				id={`${id}-panel`}
				class="paragraph-tabs"
				role="tabpanel"
				aria-labelledby={`${id}-${props.chosen}`}
			>
				<Switch>
					<Match when={props.chosen === "indents"}>
						<IndentsTab
							settings={props.settings}
							isLevelLocked={props.locked?.outlineLevel ?? false}
							onChange={props.onChange}
						/>
					</Match>
					<Match when={props.chosen === "breaks"}>
						<BreaksTab
							settings={props.settings}
							isWrapLocked={props.locked?.tightWrap ?? false}
							onChange={props.onChange}
						/>
					</Match>
				</Switch>
			</div>
		</div>
	);
}
