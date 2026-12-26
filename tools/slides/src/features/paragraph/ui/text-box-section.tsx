import type { JSX } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { PaneSection } from "../../../shared/ui/pane-section.tsx";
import { t } from "../../../text.ts";
import { layoutShown, POSITION_NAMES } from "../state.ts";

/** The Format Shape pane's Text Box section: where the text of the selected objects sits in them, then `children`, its other settings. */
export function TextBoxSection(props: {
	session: Session;
	disabled: boolean;
	children: JSX.Element;
}) {
	return (
		<PaneSection name="text-box" title={t("format-shape.text-box")} isGroup>
			<ChoiceField
				label={t("paragraph.vertical-alignment")}
				value={layoutShown().position ?? ""}
				choices={POSITION_NAMES.map((value) => ({ value, label: t(`paragraph.${value}`) }))}
				disabled={props.disabled}
				onChange={(position) => runCommand(props.session, "text.align-text", { position })}
			/>
			{props.children}
		</PaneSection>
	);
}
