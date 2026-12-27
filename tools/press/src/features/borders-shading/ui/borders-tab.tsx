import {
	CUSTOM_SIDES,
	type CustomSide,
	drawnSides,
	type GivenBox,
	LINE_WIDTHS,
} from "../../../model/box-settings.ts";
import { BorderForm } from "../../../shared/ui/border-form.tsx";
import { LineWidth } from "../../../shared/ui/line-width.tsx";
import { hasInside, type ShownBox } from "../state.ts";
import { BoxPreview } from "./box-preview.tsx";

/** The Borders tab: which borders are drawn, with which line, and how that looks. */
export function BordersTab(props: {
	settings: ShownBox;
	onChange: (changed: GivenBox) => void;
	/** Opens the dialog for the space between text and border. */
	onOptions: () => void;
}) {
	/** Text has one border all round it, so none of its sides is drawn alone. */
	const isText = () => props.settings.applyTo === "Text";
	const isInside = () => hasInside(props.settings.applyTo);
	const sides = () => CUSTOM_SIDES.filter((side) => side !== "inside-horizontal" || isInside());
	const drawn = () =>
		drawnSides(props.settings.setting ?? "None", props.settings.sides ?? []) as readonly string[];
	const toggle = (side: CustomSide) => {
		const others = CUSTOM_SIDES.filter((each) => drawn().includes(each) !== (each === side));
		props.onChange({ setting: "Custom", sides: others });
	};
	const chooseWidth = (chosen: number) => {
		const width = LINE_WIDTHS.find((each) => each === chosen);
		if (width !== undefined) props.onChange({ width });
	};
	return (
		<BorderForm
			settings={props.settings}
			sides={sides()}
			drawn={drawn()}
			hasOneBorder={isText()}
			fields={<LineWidth width={props.settings.width} onChoose={chooseWidth} />}
			preview={
				<BoxPreview
					settings={props.settings}
					hasInside={isInside()}
					onPress={isText() ? undefined : toggle}
				/>
			}
			hasOptions={props.settings.applyTo === "Paragraph"}
			onChange={props.onChange}
			onToggle={toggle}
			onOptions={props.onOptions}
		/>
	);
}
