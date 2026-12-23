import { createEffect, createSignal, For, untrack } from "solid-js";
import {
	type ColourModel,
	hexOfParts,
	MOST_PART,
	partsOf,
	typedHex,
} from "../../../model/colour-parts.ts";
import { t } from "../../../text.ts";
import "./custom-colour.css";

const PART_NAMES = {
	RGB: ["colours.red", "colours.green", "colours.blue"],
	HSL: ["colours.hue", "colours.saturation", "colours.luminosity"],
} as const;

type Three = readonly [number, number, number];

/** Three numbers with the one at `at` changed, kept to a whole number from 0 to the largest. */
function withPart(parts: Three, at: number, typed: number): Three {
	const value = Math.round(Math.min(MOST_PART, Math.max(0, typed)));
	const [one, two, three] = parts;
	return [at === 0 ? value : one, at === 1 ? value : two, at === 2 ? value : three];
}

function PartField(props: { name: string; value: number; onType: (value: number) => void }) {
	const onInput = ({ valueAsNumber }: HTMLInputElement) => {
		if (Number.isFinite(valueAsNumber)) props.onType(valueAsNumber);
	};
	return (
		<label class="field">
			{props.name}
			<input
				type="number"
				min={0}
				max={MOST_PART}
				value={props.value}
				onInput={(event) => onInput(event.currentTarget)}
				onBlur={(event) => {
					event.currentTarget.value = String(props.value);
				}}
			/>
		</label>
	);
}

/** The colour as #RRGGBB, which stays as typed while it stands for the same colour. */
function HexField(props: { colour: string; onChange: (colour: string) => void }) {
	let box: HTMLInputElement | undefined;
	createEffect(() => {
		const { colour } = props;
		if (box !== undefined && typedHex(box.value) !== colour) box.value = colour;
	});
	const onInput = (text: string) => {
		const colour = typedHex(text);
		if (colour !== undefined) props.onChange(colour);
	};
	return (
		<label class="field">
			{t("colours.hex")}
			<input
				ref={box}
				type="text"
				autocomplete="off"
				spellcheck={false}
				onInput={(event) => onInput(event.currentTarget.value)}
				onBlur={(event) => {
					event.currentTarget.value = props.colour;
				}}
			/>
		</label>
	);
}

/** The Custom tab: a colour as three numbers of a colour model and as #RRGGBB, each kept in step with the other. */
export function CustomColour(props: {
	colour: string;
	onChange: (colour: string) => void;
	onAccept: () => void;
}) {
	const [chosen, setChosen] = createSignal(partsOf(props.colour, "RGB"));
	createEffect(() => {
		// Numbers that make this colour already stay as typed, as several of a model can make one.
		if (hexOfParts(untrack(chosen)) !== props.colour) setModel(untrack(chosen).model);
	});
	const setModel = (model: ColourModel) => setChosen(partsOf(props.colour, model));
	const setPart = (at: number, value: number) => {
		const { model, parts } = chosen();
		props.onChange(hexOfParts(setChosen({ model, parts: withPart(parts, at, value) })));
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Enter" && !event.isComposing) props.onAccept();
	};
	return (
		<div class="custom-colour" role="none" onKeyDown={onKeyDown}>
			<label class="field">
				{t("colours.model")}
				<select
					value={chosen().model}
					onChange={(event) => setModel(event.currentTarget.value === "HSL" ? "HSL" : "RGB")}
				>
					<option value="RGB">{t("colours.rgb")}</option>
					<option value="HSL">{t("colours.hsl")}</option>
				</select>
			</label>
			<For each={PART_NAMES[chosen().model]}>
				{(name, at) => (
					<PartField
						name={t(name)}
						value={chosen().parts[at()] ?? 0}
						onType={(value) => setPart(at(), value)}
					/>
				)}
			</For>
			<HexField colour={props.colour} onChange={props.onChange} />
		</div>
	);
}
