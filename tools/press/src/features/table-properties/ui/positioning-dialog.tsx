import { createMemo, createSignal, For } from "solid-js";
import { inUnits, lengthUnit } from "../../../model/length-unit.ts";
import {
	FROM_ACROSS,
	FROM_DOWN,
	type PlaceChange,
	SIDES_ACROSS,
	SIDES_DOWN,
	type TablePlace,
} from "../../../model/table-place.ts";
import {
	typedAcross,
	typedDown,
	typedFromDown,
	typedMoving,
	wholePlace,
} from "../../../model/typed-place.ts";
import { DialogPart } from "../../../shared/ui/dialog-part.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { SettingBox } from "../../../shared/ui/setting-box.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { DISTANCE_RANGE, shownPlace } from "../state.ts";

/** What the Table Positioning dialog and its parts share. */
interface PlaceProps {
	readonly shown: TablePlace;
	readonly onType: (typed: PlaceChange) => void;
}

const DISTANCES = [
	["top", "fromTop"],
	["left", "fromLeft"],
	["bottom", "fromBottom"],
	["right", "fromRight"],
] as const;

/** The box for a position: a side to choose, or a length to type. */
function PositionBox(props: {
	sides: readonly (typeof SIDES_ACROSS | typeof SIDES_DOWN)[number][];
	side: string | null;
	length: number | null;
	onChoose: (text: string) => void;
}) {
	// The box finds the choice that is on by its object, so that they are made once.
	const choices = createMemo(() =>
		props.sides.map((value) => ({ value, label: t(`table-positioning.${value}`) })),
	);
	const shown = () => {
		const chosen = choices().find(({ value }) => value === props.side);
		if (chosen !== undefined) return chosen.label;
		const length = inUnits(props.length ?? 0);
		return t("table-positioning.length", { length, unit: lengthUnit().sign });
	};
	return (
		<SettingBox
			label={t("table-positioning.position")}
			value={props.side ?? ""}
			shown={shown()}
			groups={[{ label: "", choices: choices() }]}
			onChoose={props.onChoose}
		/>
	);
}

/** Where the table is across the page and down it. */
function PositionParts(props: PlaceProps) {
	const isInText = () => props.shown.verticalFrom === "paragraph";
	const hasSide = () => props.shown.verticalAlign !== null;
	return (
		<>
			<DialogPart heading={t("table-positioning.horizontal")}>
				<PositionBox
					sides={SIDES_ACROSS}
					side={props.shown.horizontal}
					length={props.shown.left}
					onChoose={(text) => props.onType(typedAcross(text))}
				/>
				<ListSetting
					label={t("table-positioning.relative-to")}
					choices={FROM_ACROSS}
					chosen={props.shown.horizontalFrom}
					nameOf={(from) => t(`table-positioning.${from}`)}
					onChoose={(horizontalFrom) => props.onType({ horizontalFrom })}
				/>
			</DialogPart>
			<DialogPart heading={t("table-positioning.vertical")}>
				<PositionBox
					sides={SIDES_DOWN}
					side={props.shown.verticalAlign}
					length={props.shown.vertical}
					onChoose={(text) => props.onType(typedDown(text, isInText()))}
				/>
				<ListSetting
					label={t("table-positioning.relative-to")}
					choices={FROM_DOWN}
					chosen={props.shown.verticalFrom}
					nameOf={(from) => t(`table-positioning.${from}`)}
					onChoose={(from) => props.onType(typedFromDown(from, hasSide()))}
				/>
			</DialogPart>
		</>
	);
}

/** How far text stays away from the table, and what the table does as the text changes. */
function SurroundingParts(props: PlaceProps) {
	return (
		<>
			<DialogPart heading={t("table-positioning.distance")}>
				<For each={DISTANCES}>
					{([side, name]) => (
						<LengthField
							label={t(`table-positioning.${side}`)}
							unit={lengthUnit().sign}
							value={props.shown[name]}
							range={DISTANCE_RANGE}
							scale={lengthUnit().points}
							step={lengthUnit().step}
							onType={(distance) => props.onType({ [name]: distance })}
						/>
					)}
				</For>
			</DialogPart>
			<DialogPart heading={t("table-positioning.options")}>
				<TickBox
					label={t("table-positioning.move-with-text")}
					checked={props.shown.moveWithText}
					onChange={(moves) => props.onType(typedMoving(moves))}
				/>
				<TickBox
					label={t("table-positioning.allow-overlap")}
					checked={props.shown.allowOverlap}
					onChange={(allowOverlap) => props.onType({ allowOverlap })}
				/>
			</DialogPart>
		</>
	);
}

/** Asks where a table stands that text goes round. OK hands on all of the place that it shows. */
export function PositioningDialog(props: {
	open: boolean;
	/** What was typed in it before. */
	typed: PlaceChange;
	onType: (typed: PlaceChange) => void;
	onClose: () => void;
}) {
	const [typed, setTyped] = createSignal<PlaceChange>({});
	const type = (changed: PlaceChange) => setTyped((before) => ({ ...before, ...changed }));
	const shown = () => shownPlace(typed());
	return (
		<SettingDialog
			open={props.open}
			title={t("table-positioning.title")}
			onOpen={() => setTyped(props.typed)}
			onAccept={() => props.onType(wholePlace(shown()))}
			onClose={props.onClose}
		>
			<PositionParts shown={shown()} onType={type} />
			<SurroundingParts shown={shown()} onType={type} />
		</SettingDialog>
	);
}
