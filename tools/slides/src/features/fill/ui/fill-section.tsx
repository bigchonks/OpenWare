import { createSignal, For, type JSX, Show } from "solid-js";
import { nameOfColour } from "../../../model/named-colour.ts";
import { selectedShapes } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { TransparencyField } from "../../../shared/ui/transparency-field.tsx";
import { t } from "../../../text.ts";
import { fillShown } from "../state.ts";
import "./fill-section.css";

/** The fill that Solid fill gives a shape that has no colour yet. */
const FIRST_COLOUR = "Accent 1";

/** The kinds of fill, in the order the section lists them. One without a command is not part of Slides yet, and only shows that a shape has it. */
const KINDS = [
	{ kind: "none", label: "fill.none", command: "shape.no-fill" },
	{ kind: "solid", label: "fill.solid", command: "shape.fill" },
	{ kind: "gradient", label: "fill.gradient-fill" },
	{ kind: "picture", label: "fill.picture-fill" },
	{ kind: "pattern", label: "fill.pattern" },
	{ kind: "background", label: "fill.background", command: "shape.fill-background" },
] as const;

/** A solid fill's colour, which `colourMenu` changes, and its transparency. */
function SolidSettings(props: { session: Session; colourMenu: JSX.Element }) {
	/** The transparency while its slider or number is being changed. */
	const [draft, setDraft] = createSignal<number | null>(null);
	const colour = () => fillShown().colour;
	const transparency = () => draft() ?? colour()?.transparency ?? 0;
	const commit = (value: number) => {
		const filled = colour();
		const name = filled === null ? FIRST_COLOUR : nameOfColour(filled);
		runCommand(props.session, "shape.fill", { colour: name, transparency: value });
		setDraft(null);
	};
	return (
		<div class="fill-section__settings">
			<div class="fill-section__colour">
				{props.colourMenu}
				<span
					class="fill-section__sample"
					style={{ "background-color": colour()?.hex, opacity: 1 - transparency() / 100 }}
				/>
			</div>
			<TransparencyField value={transparency()} onInput={setDraft} onCommit={commit} />
		</div>
	);
}

/** The Format Shape pane's Fill section: the kind of the selected shapes' fill, and a solid fill's settings. `colourMenu` is the button that opens the colours. */
export function FillSection(props: { session: Session; colourMenu: JSX.Element }) {
	const choose = (command: string) => {
		const args = command === "shape.fill" ? { colour: FIRST_COLOUR } : {};
		runCommand(props.session, command, args);
	};
	return (
		<section class="fill-section" aria-labelledby="fill-section-title">
			<h3 id="fill-section-title">{t("fill.title")}</h3>
			<fieldset
				class="fill-section__kinds"
				aria-labelledby="fill-section-title"
				disabled={selectedShapes().length === 0}
			>
				<For each={KINDS}>
					{(each) => (
						<label class="fill-section__kind">
							<input
								type="radio"
								name="fill-kind"
								checked={fillShown().kind === each.kind}
								disabled={!("command" in each)}
								onChange={() => "command" in each && choose(each.command)}
							/>
							{t(each.label)}
						</label>
					)}
				</For>
			</fieldset>
			<Show when={fillShown().kind === "solid"}>
				<SolidSettings session={props.session} colourMenu={props.colourMenu} />
			</Show>
		</section>
	);
}
