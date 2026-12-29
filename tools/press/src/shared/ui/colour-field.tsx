import { type AUTOMATIC, NO_COLOUR } from "../../model/box-elements.ts";
import { colourLabel, moreColours, pickerColours } from "../../model/colour-picker.ts";
import { currentDocument } from "../../model/document.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { colourHex } from "../../model/text-colour.ts";
import { DialogMenu } from "./dialog-menu.tsx";
import "./colour-field.css";

/** A button of the dialog that shows a colour and opens the colour picker for another. */
export function ColourField(props: {
	label: string;
	/** The name of the colour, or null where it differs in what is selected. */
	colour: string | null;
	/** What stands first in the picker, if anything: no colour, or the automatic one. */
	first?: typeof AUTOMATIC | typeof NO_COLOUR;
	disabled?: boolean;
	onChoose: (colour: string) => void;
}) {
	const theme = () => currentDocument().looks.theme;
	const hex = () => {
		const { colour } = props;
		return colour === null || colour === NO_COLOUR ? undefined : colourHex(colour, theme());
	};
	const firstActions = (): MenuAction[] => {
		const { first } = props;
		if (first === undefined) return [];
		return [{ label: colourLabel(first, theme()), run: () => props.onChoose(first) }];
	};
	const actions = (): MenuAction[] => [
		...firstActions(),
		...pickerColours(theme(), props.onChoose),
		moreColours(() => hex() ?? "#FFFFFF", props.onChoose),
	];
	return (
		<DialogMenu
			class="colour-field"
			label={props.label}
			value={props.colour === null ? "" : colourLabel(props.colour, theme())}
			actions={actions()}
			disabled={props.disabled}
		>
			<span class="colour-field__sample" style={{ "background-color": hex() }} />
		</DialogMenu>
	);
}
