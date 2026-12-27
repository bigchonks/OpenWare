import { borderStrokes } from "../../../model/border-strokes.ts";
import { boxPreview, type SharedBox } from "../../../model/box-settings.ts";
import { currentDocument } from "../../../model/document.ts";
import type { FromText } from "../../../model/text-spaces.ts";
import { BorderPreview } from "../../../shared/ui/border-preview.tsx";

const PAPER = { left: 0, top: 0, width: 160, height: 104 };
const BOX = { left: 28, top: 22, width: 104, height: 60 };
const MIDDLE = BOX.top + BOX.height / 2;

/** The lines of two paragraphs. */
const TEXT = [
	{ left: 38, top: 32, width: 84 },
	{ left: 38, top: 42, width: 64 },
	{ left: 38, top: 58, width: 84 },
	{ left: 38, top: 68, width: 48 },
] as const;

/** A picture of a paragraph with the dialog's borders and shading. A press beside one of its sides hands on that side. */
export function BoxPreview(props: {
	settings: SharedBox;
	/** Whether a line parts what it is for. */
	hasInside: boolean;
	onPress?: ((side: keyof FromText) => void) | undefined;
}) {
	const look = () => boxPreview(props.settings, currentDocument().looks.theme);
	const strokes = () => {
		const { borders, between } = look();
		const line = { ...BOX, top: MIDDLE, height: 0 };
		const inside = props.hasInside ? borderStrokes(line, { top: between }) : [];
		return [...borderStrokes(BOX, borders), ...inside];
	};
	return (
		<BorderPreview
			paper={PAPER}
			box={BOX}
			fill={look().fill}
			strokes={strokes()}
			text={TEXT}
			onPress={props.onPress}
		/>
	);
}
