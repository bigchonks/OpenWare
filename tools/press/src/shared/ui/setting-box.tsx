import type { ComponentProps } from "solid-js";
import { ComboBox } from "./combo-box.tsx";

/** A setting of a dialog that is typed or chosen from a list, under its name. */
export function SettingBox(
	props: Pick<ComponentProps<typeof ComboBox>, "label" | "value" | "groups" | "onChoose"> &
		Partial<Pick<ComponentProps<typeof ComboBox>, "shown" | "completes" | "onOpen" | "disabled">>,
) {
	return (
		<div class="field">
			<span aria-hidden="true">{props.label}</span>
			<ComboBox {...props} disabled={props.disabled === true} isInDialog={true} />
		</div>
	);
}
