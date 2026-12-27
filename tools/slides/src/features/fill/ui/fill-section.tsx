import { type JSX, Show } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { nameOfColour } from "../../../model/named-colour.ts";
import { selectedShapes } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { askedSection } from "../../../model/task-pane.ts";
import { KindSection } from "../../../shared/ui/kind-section.tsx";
import { SolidSettings } from "../../../shared/ui/solid-settings.tsx";
import { t } from "../../../text.ts";
import { fillShown } from "../state.ts";

/** The fill that Solid fill gives a shape that has no colour yet. */
const FIRST_COLOUR = "Accent 1";

/** The texture that Picture or texture fill starts with. */
const FIRST_TEXTURE = "Papyrus";

/** The kinds of fill, in the order the section lists them. */
const KINDS = [
	{ kind: "none", label: "fill.none", command: "shape.no-fill" },
	{ kind: "solid", label: "fill.solid", command: "shape.fill" },
	{ kind: "gradient", label: "fill.gradient-fill", command: "shape.gradient" },
	{ kind: "picture", label: "fill.picture-fill", command: "shape.fill-texture" },
	{ kind: "pattern", label: "fill.pattern", command: "shape.fill-pattern" },
	{ kind: "background", label: "fill.background", command: "shape.fill-background" },
] as const;

/** What the commands of some kinds are run with. */
const FIRST_SETTINGS: Readonly<Record<string, Arguments>> = {
	"shape.fill": { colour: FIRST_COLOUR },
	"shape.fill-texture": { texture: FIRST_TEXTURE },
};

/** The Format Shape pane's Fill section: the kind of the selected shapes' fill, and a solid fill's settings. `colourMenu` is the button that opens the colours, and `children` are the settings of the other kinds. */
export function FillSection(props: {
	session: Session;
	colourMenu: JSX.Element;
	children: JSX.Element;
}) {
	const choose = (command: string) =>
		runCommand(props.session, command, FIRST_SETTINGS[command] ?? {});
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
			isAskedFor={askedSection() === "fill"}
			onChoose={choose}
		>
			<Show when={fillShown().kind === "solid"}>
				<SolidSettings
					colour={fillShown().colour}
					colourMenu={props.colourMenu}
					onTransparency={setTransparency}
				/>
			</Show>
			{props.children}
		</KindSection>
	);
}
