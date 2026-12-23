import { createSignal, For, Show } from "solid-js";
import { type ColourModel, type CustomColour, withNumber } from "../../../model/custom-colour.ts";
import { t } from "../../../text.ts";
import "./custom-colour-fields.css";

const MOST = 255;

const PARTS = {
	RGB: ["colours.red", "colours.green", "colours.blue"],
	HSL: ["colours.hue", "colours.saturation", "colours.luminosity"],
} as const satisfies Readonly<Record<ColourModel, readonly string[]>>;

/** The Colours dialog's Custom tab: the numbers of a colour in the RGB or HSL model, and its hex value, kept in step. */
export function CustomColourFields(props: {
	colour: CustomColour;
	/** What Hex reads, which may be no colour while it is typed. */
	hex: string;
	hasProblem: boolean;
	onChange: (colour: CustomColour) => void;
	onTypeHex: (text: string) => void;
	onAccept: () => void;
}) {
	const [model, setModel] = createSignal<ColourModel>("RGB");
	const changePart = (part: number, value: number) => {
		if (Number.isInteger(value) && value >= 0 && value <= MOST) {
			props.onChange(withNumber(props.colour, { model: model(), part }, value));
		}
	};
	return (
		<div class="custom-colour-fields">
			<label class="field">
				{t("colours.model")}
				<select
					value={model()}
					onChange={(event) => setModel(event.currentTarget.value as ColourModel)}
				>
					<option value="RGB">{t("colours.rgb")}</option>
					<option value="HSL">{t("colours.hsl")}</option>
				</select>
			</label>
			<For each={PARTS[model()]}>
				{(label, part) => (
					<label class="field">
						{t(label)}
						<input
							type="number"
							min="0"
							max={MOST}
							value={props.colour[model()][part()]}
							onInput={(event) => changePart(part(), event.currentTarget.valueAsNumber)}
						/>
					</label>
				)}
			</For>
			<label class="field">
				{t("colours.hex")}
				<input
					type="text"
					autocomplete="off"
					spellcheck={false}
					value={props.hex}
					aria-invalid={props.hasProblem}
					aria-describedby={props.hasProblem ? "colours-hex-problem" : undefined}
					onInput={(event) => props.onTypeHex(event.currentTarget.value)}
					onKeyDown={(event) => event.key === "Enter" && !event.isComposing && props.onAccept()}
				/>
			</label>
			<Show when={props.hasProblem}>
				<p id="colours-hex-problem" role="alert" class="notice notice--danger">
					{t("colours.hex-problem")}
				</p>
			</Show>
		</div>
	);
}
