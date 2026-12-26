import { createUniqueId, For } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { PaneSection } from "../../../shared/ui/pane-section.tsx";
import { t } from "../../../text.ts";
import { CROP_FIELDS, type CropSetting, cropShown } from "../state.ts";
import "./crop-section.css";

const PICTURE_SETTINGS = ["pictureWidth", "pictureHeight", "offsetX", "offsetY"] as const;
const CROP_SETTINGS = ["cropWidth", "cropHeight", "cropLeft", "cropTop"] as const;

/** Some of the section's fields under a title. They are blank unless one picture alone is selected. */
function SettingGroup(props: { session: Session; title: string; names: readonly CropSetting[] }) {
	const id = createUniqueId();
	const set = (name: CropSetting) => (value: number | undefined) => {
		if (value !== undefined) runCommand(props.session, "picture.crop-position", { [name]: value });
	};
	return (
		<fieldset class="crop-section__group" aria-labelledby={id}>
			<h4 id={id} class="crop-section__title">
				{props.title}
			</h4>
			<For each={props.names}>
				{(name) => (
					<NumberField
						label={t(CROP_FIELDS[name].label)}
						value={cropShown()?.[name] ?? null}
						least={CROP_FIELDS[name].least}
						most={CROP_FIELDS[name].most}
						unit={lengthUnit(navigator.language)}
						disabled={cropShown() === null}
						onCommit={set(name)}
					/>
				)}
			</For>
		</fieldset>
	);
}

/** The Format Picture pane's Crop section: the size of the whole picture and its place in the crop frame, and the frame's own size and place on the slide. */
export function CropSection(props: { session: Session }) {
	return (
		<PaneSection name="crop" title={t("picture.crop")}>
			<SettingGroup
				session={props.session}
				title={t("picture.position")}
				names={PICTURE_SETTINGS}
			/>
			<SettingGroup
				session={props.session}
				title={t("picture.crop-position")}
				names={CROP_SETTINGS}
			/>
		</PaneSection>
	);
}
