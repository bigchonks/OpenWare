import { type JSX, Show } from "solid-js";
import { nameOfColour } from "../../../model/named-colour.ts";
import { selectedShapes } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { KindSection } from "../../../shared/ui/kind-section.tsx";
import { SolidSettings } from "../../../shared/ui/solid-settings.tsx";
import { t } from "../../../text.ts";
import { fillShown } from "../state.ts";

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

/** The Format Shape pane's Fill section: the kind of the selected shapes' fill, and a solid fill's settings. `colourMenu` is the button that opens the colours. */
export function FillSection(props: { session: Session; colourMenu: JSX.Element }) {
	const choose = (command: string) => {
		const args = command === "shape.fill" ? { colour: FIRST_COLOUR } : {};
		runCommand(props.session, command, args);
	};
	const setTransparency = (transparency: number) => {
		const { colour } = fillShown();
		const name = colour === null ? FIRST_COLOUR : nameOfColour(colour);
		runCommand(props.session, "shape.fill", { colour: name, transparency });
	};
	return (
		<KindSection
			name="fill"
			title={t("fill.title")}
			kinds={KINDS}
			shown={fillShown().kind}
			disabled={selectedShapes().length === 0}
			onChoose={choose}
		>
			<Show when={fillShown().kind === "solid"}>
				<SolidSettings
					colour={fillShown().colour}
					colourMenu={props.colourMenu}
					onTransparency={setTransparency}
				/>
			</Show>
		</KindSection>
	);
}
