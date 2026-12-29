import { createEffect, createSignal, on } from "solid-js";
import { inUnits, lengthUnit, limitInUnits } from "../../../model/length-unit.ts";
import { LEAST_WIDTH, MOST_WIDTH } from "../../../model/table-limits.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { t } from "../../../text.ts";
import type { TableSettings } from "../state.ts";

type Width = TableSettings["columnWidth"];

/** Where an arrow key starts from Auto, in points: at the whole number of the unit that is nearest to a centimetre, one at least. */
const FIRST = POINTS_PER_CENTIMETRE;

function shownWidth(width: Width): string {
	return width === "auto"
		? t("tables.auto")
		: t("tables.length", { width: inUnits(width), unit: lengthUnit().sign });
}

/** The width in points that a text gives in the unit shown, auto for the word or an empty box, or not a number for another text. */
function typedWidth(text: string): Width {
	const typed = text.trim().toLowerCase();
	if (typed === "" || typed === t("tables.auto").toLowerCase()) return "auto";
	const { sign, points } = lengthUnit();
	const written = typed.endsWith(sign) ? typed.slice(0, -sign.length).trimEnd() : typed;
	return Number(written.replace(",", ".")) * points;
}

/** The width that an arrow key goes to from another one, or undefined for other keys and from no width. */
function steppedWidth(width: Width, key: string): number | undefined {
	const { step: size, points } = lengthUnit();
	const step = new Map([
		["ArrowUp", size],
		["ArrowDown", -size],
	]).get(key);
	if (step === undefined || Number.isNaN(width)) return undefined;
	const first = Math.max(1, Math.round(FIRST / points));
	const before = width === "auto" ? first - step : inUnits(width);
	const next = (before + step) * points;
	return Math.min(MOST_WIDTH, Math.max(LEAST_WIDTH, next));
}

/** The box for the width of a new table's columns, which reads Auto until a width is typed. */
export function WidthBox(props: {
	width: Width;
	disabled: boolean;
	onChange: (width: Width) => void;
}) {
	const [text, setText] = createSignal(shownWidth(props.width));
	createEffect(
		on(
			() => props.width,
			(width) => {
				if (typedWidth(text()) !== width) setText(shownWidth(width));
			},
		),
	);
	const type = (typed: string) => {
		setText(typed);
		props.onChange(typedWidth(typed));
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const width = steppedWidth(props.width, event.key);
		if (width === undefined) return;
		event.preventDefault();
		type(shownWidth(width));
	};
	/** Writes a width that was typed as the box shows it. */
	const onBlur = () => {
		if (!Number.isNaN(props.width)) setText(shownWidth(props.width));
	};
	const known = () => (Number.isFinite(props.width) ? inUnits(Number(props.width)) : undefined);
	return (
		<input
			type="text"
			role="spinbutton"
			autocomplete="off"
			aria-label={t("tables.column-width")}
			aria-valuemin={limitInUnits(LEAST_WIDTH)}
			aria-valuemax={limitInUnits(MOST_WIDTH)}
			aria-valuenow={known()}
			aria-valuetext={text()}
			disabled={props.disabled}
			value={text()}
			onInput={(event) => type(event.currentTarget.value)}
			onKeyDown={onKeyDown}
			onBlur={onBlur}
		/>
	);
}
