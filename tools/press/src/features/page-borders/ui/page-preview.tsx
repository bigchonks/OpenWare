import { currentDocument } from "../../../model/document.ts";
import { type PageBorderSettings, previewedSides } from "../../../model/page-border-settings.ts";
import { pageBorderStrokes } from "../../../model/page-border-strokes.ts";
import type { PageBorder, PageSide } from "../../../model/page-borders.ts";
import { BorderPreview } from "../../../shared/ui/border-preview.tsx";

/** A small page, the lines of its text, and the area that its border goes round. */
const PAPER = { left: 42, top: 0, width: 76, height: 104 };
const BOX = { left: 51, top: 9, width: 58, height: 86 };
const TEXT = [20, 30, 40, 50, 60, 70, 80].map((top, index) => ({
	...{ left: 62, top },
	width: index % 3 === 2 ? 24 : 36,
}));

/** How much smaller than on a page its border is drawn. */
const SCALE = 0.5;

function scaled(border: PageBorder): PageBorder {
	const { lineWidth, width } = border;
	return { ...border, lineWidth: lineWidth * SCALE, width: width * SCALE };
}

/** A picture of a page with the border that the dialog sets. A press beside one of its sides hands on that side. */
export function PagePreview(props: {
	settings: PageBorderSettings;
	onPress: (side: PageSide) => void;
}) {
	const strokes = () => {
		const own = previewedSides(props.settings, currentDocument().looks.theme);
		const sides = Object.fromEntries(
			Object.entries(own).map(([side, border]) => [side, scaled(border)]),
		);
		return pageBorderStrokes({ sides, area: BOX, isInFront: true, alignsEdges: false });
	};
	return (
		<BorderPreview
			paper={PAPER}
			box={BOX}
			fill={null}
			strokes={strokes()}
			text={TEXT}
			onPress={props.onPress}
		/>
	);
}
