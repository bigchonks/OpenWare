import { createSignal, createUniqueId } from "solid-js";
import { type AUTOMATIC, NO_COLOUR } from "../../../model/box-elements.ts";
import { colourLabel, moreColours, pickerColours } from "../../../model/colour-picker.ts";
import { currentDocument } from "../../../model/document.ts";
import type { MenuAction } from "../../../model/menu-action.ts";
import { colourHex } from "../../../model/text-colour.ts";
import { MenuList } from "../../../shared/ui/menu-list.tsx";
import "./colour-field.css";

/** A button of the dialog that shows a colour and opens the colour picker for another. */
export function ColourField(props: {
	label: string;
	/** The name of the colour, or null where it differs in what is selected. */
	colour: string | null;
	/** What stands first in the picker: no colour, or the automatic one. */
	first: typeof AUTOMATIC | typeof NO_COLOUR;
	disabled?: boolean;
	onChoose: (colour: string) => void;
}) {
	const [open, setOpen] = createSignal(false);
	const [corner, setCorner] = createSignal({ left: 0, top: 0 });
	const id = createUniqueId();
	let trigger: HTMLButtonElement | undefined;
	const theme = () => currentDocument().looks.theme;
	const hex = () => {
		const { colour } = props;
		return colour === null || colour === NO_COLOUR ? undefined : colourHex(colour, theme());
	};
	const actions = (): MenuAction[] => [
		{ label: colourLabel(props.first, theme()), run: () => props.onChoose(props.first) },
		...pickerColours(theme(), props.onChoose),
		moreColours(() => hex() ?? "#FFFFFF", props.onChoose),
	];
	const show = () => {
		const box = trigger?.getBoundingClientRect();
		if (box !== undefined) setCorner({ left: box.left, top: box.bottom });
		setOpen(!open());
	};
	const close = () => {
		setOpen(false);
		trigger?.focus();
	};
	const choose = (action: MenuAction) => {
		close();
		action.run?.();
	};
	const onFocusOut = ({ currentTarget, relatedTarget }: FocusEvent & { currentTarget: Node }) => {
		const isInside = relatedTarget instanceof Node && currentTarget.contains(relatedTarget);
		if (!isInside) setOpen(false);
	};
	return (
		<div
			class="menu colour-field"
			role="none"
			style={{
				"--colour-field-left": `${corner().left}px`,
				"--colour-field-top": `${corner().top}px`,
			}}
			onFocusOut={onFocusOut}
		>
			<button
				ref={trigger}
				type="button"
				disabled={props.disabled}
				aria-haspopup="menu"
				aria-expanded={open()}
				aria-describedby={id}
				title={props.colour === null ? undefined : colourLabel(props.colour, theme())}
				onClick={show}
			>
				<span class="colour-field__sample" style={{ "background-color": hex() }} />
				{props.label}
			</button>
			<span id={id} hidden>
				{props.colour === null ? "" : colourLabel(props.colour, theme())}
			</span>
			<MenuList
				label={props.label}
				actions={actions()}
				open={open()}
				onChoose={choose}
				onClose={close}
			/>
		</div>
	);
}
