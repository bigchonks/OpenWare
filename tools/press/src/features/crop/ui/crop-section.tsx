import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, For, Show } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import { CentimetreField } from "../../../shared/ui/centimetre-field.tsx";
import { t } from "../../../text.ts";
import { fieldRange, SECTION_FIELDS, sectionSettings, setLength } from "../state.ts";
import "./crop-section.css";

const GROUPS = ["picture-position", "crop-position"] as const;

type Settings = NonNullable<ReturnType<typeof sectionSettings>>;

/** The lengths under one heading of the section, each of which changes the picture at once. */
function SectionGroup(props: {
	group: (typeof GROUPS)[number];
	settings: Settings;
	isLocked: boolean;
	session: HeadlessSession;
}) {
	return (
		<fieldset class="crop-section__group">
			<legend>{t(`crop.${props.group}`)}</legend>
			<For each={SECTION_FIELDS[props.group]}>
				{(field) => (
					<CentimetreField
						label={t(`crop.${field}`)}
						value={props.settings.lengths[field]}
						range={fieldRange(field)}
						disabled={props.isLocked || props.settings.isDisabled(field)}
						onChange={(length) => setLength(props.session, field, length)}
					/>
				)}
			</For>
		</fieldset>
	);
}

/** The Crop section of the Format Picture pane, which follows the selection. */
export function CropSection(props: { session: HeadlessSession; state: CommandState }) {
	const settings = createMemo(sectionSettings);
	return (
		<Show when={settings()} fallback={<p class="crop-section__none">{t("crop.none-selected")}</p>}>
			{(shown) => (
				<fieldset class="crop-section">
					<legend>{t("pictures.crop")}</legend>
					<For each={GROUPS}>
						{(group) => (
							<SectionGroup
								group={group}
								settings={shown()}
								isLocked={props.state.disabled.includes("picture.crop-position")}
								session={props.session}
							/>
						)}
					</For>
				</fieldset>
			)}
		</Show>
	);
}
