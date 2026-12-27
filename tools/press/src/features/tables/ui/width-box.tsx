import { createEffect, createSignal, on } from "solid-js";
import { LEAST_WIDTH, MOST_WIDTH, SHOWN_WIDTHS } from "../../../model/table-limits.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { t } from "../../../text.ts";
import type { TableSettings } from "../state.ts";

type Width = TableSettings["columnWidth"];

/** How far an arrow key moves the width, and where it starts from Auto, in centimetres. */
const STEP = 0.1;
const FIRST = 1;

function centimetres(points: number): number {
	return Number((points / POINTS_PER_CENTIMETRE).toFixed(2));
}

function shownWidth(width: Width): string {
	return width === "auto"
		? t("tables.auto")
		: t("tables.centimetres", { width: centimetres(width) });
}

/** The width in points that a text gives in centimetres, auto for the word or an empty box, or not a number for another text. */
function typedWidth(text: string): Width {
	const typed = text.trim().toLowerCase();
	if (typed === "" || typed === t("tables.auto").toLowerCase()) return "auto";
	return Number(typed.replace(/\s*cm$/, "").replace(",", ".")) * POINTS_PER_CENTIMETRE;
}

/** The width that an arrow key goes to from another one, or undefined for other keys and from no width. */
function steppedWidth(width: Width, key: string): number | undefined {
	const step = new Map([
		["ArrowUp", STEP],
		["ArrowDown", -STEP],
	]).get(key);
	if (step === undefined || Number.isNaN(width)) return undefined;
	const before = width === "auto" ? FIRST - step : centimetres(width);
	const next = (before + step) * POINTS_PER_CENTIMETRE;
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
	const known = () => (Number.isFinite(props.width) ? centimetres(Number(props.width)) : undefined);
	return (
		<input
			type="text"
			role="spinbutton"
			autocomplete="off"
			aria-label={t("tables.column-width")}
			aria-valuemin={SHOWN_WIDTHS.least}
			aria-valuemax={SHOWN_WIDTHS.most}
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
