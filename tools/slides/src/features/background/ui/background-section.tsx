import { type ComponentProps, type JSX, Show } from "solid-js";
import { presetName } from "../../../model/gradient-settings.ts";
import type { Session } from "../../../model/session.ts";
import { askedSection } from "../../../model/task-pane.ts";
import { FillEffectSettings } from "../../../shared/ui/fill-effect-settings.tsx";
import { KindSection } from "../../../shared/ui/kind-section.tsx";
import { SolidSettings } from "../../../shared/ui/solid-settings.tsx";
import { t } from "../../../text.ts";
import { backgroundFill, setBackgroundColour, setBackgroundTexture } from "../state.ts";

const COMMAND = "design.background-fill";

/** The kinds of background, in the order the section lists them. */
const KINDS = [
	{ kind: "solid", label: "fill.solid", command: COMMAND },
	{ kind: "gradient", label: "fill.gradient-fill", command: COMMAND },
	{ kind: "picture", label: "fill.picture-fill", command: COMMAND },
	{ kind: "pattern", label: "fill.pattern", command: COMMAND },
] as const;

/** The texture that Picture or texture fill starts with. */
const FIRST_TEXTURE = "Papyrus";

/** What a gradient and a pattern start with, as those of the background's own colour, white at first, would not show. */
const FIRST_GRADIENT = { preset: presetName("Light Gradient", 1) } as const;
const FIRST_PATTERN = { foreground: "Accent 1", background: "Background 1" } as const;

/** Gives the backgrounds a fill of each kind, as the choice of it does. */
const CHOOSING: Readonly<Record<string, (session: Session) => void>> = {
	solid: (session) => setBackgroundColour(session, {}),
	gradient: (session) => backgroundFill.setGradient(session, FIRST_GRADIENT),
	picture: (session) => setBackgroundTexture(session, FIRST_TEXTURE),
	pattern: (session) => backgroundFill.fillWithPattern(session, FIRST_PATTERN),
};

/** The Format Background pane's Fill section: the kind of the background and its settings. `colourMenu` is the button that opens the colours of a solid one, and `menu` draws those of the other settings. */
export function BackgroundSection(props: {
	session: Session;
	disabled: boolean;
	colourMenu: JSX.Element;
	menu: ComponentProps<typeof FillEffectSettings>["menu"];
	/** Asks for a picture to fill with. */
	onInsert: () => void;
}) {
	const kind = () => backgroundFill.fill()?.kind;
	return (
		<KindSection
			name="background-fill"
			title={t("fill.title")}
			kinds={KINDS}
			shown={kind()}
			disabled={props.disabled}
			isAskedFor={askedSection() === "background-fill"}
			onChoose={(_, chosen) => CHOOSING[chosen]?.(props.session)}
		>
			<Show when={kind() === "solid"}>
				<SolidSettings
					colour={backgroundFill.fill()?.colour ?? null}
					colourMenu={props.colourMenu}
					onTransparency={(transparency) => setBackgroundColour(props.session, { transparency })}
				/>
			</Show>
			<FillEffectSettings
				session={props.session}
				editor={backgroundFill}
				kind={kind()}
				menu={props.menu}
				onInsert={props.onInsert}
			/>
		</KindSection>
	);
}
