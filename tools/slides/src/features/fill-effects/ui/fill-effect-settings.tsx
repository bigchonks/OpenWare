import { type JSX, Match, Switch } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { currentGradient, layoutShown, patternShown } from "../state.ts";
import { GradientFields } from "./gradient-fields.tsx";
import { PatternFields } from "./pattern-fields.tsx";
import { PictureFields } from "./picture-fields.tsx";

/** The buttons of the settings that open menus. */
interface FillEffectMenus {
	readonly gradientPresets: JSX.Element;
	readonly stopColour: JSX.Element;
	readonly textures: JSX.Element;
	readonly foreground: JSX.Element;
	readonly background: JSX.Element;
}

/** What the Format Shape pane's Fill section shows for the selected shapes' gradient, picture or pattern. */
export function FillEffectSettings(
	props: FillEffectMenus & {
		session: Session;
		kind: string | undefined;
		/** Asks for a picture to fill with. */
		onInsert: () => void;
	},
) {
	return (
		<Switch>
			<Match when={props.kind === "gradient" && currentGradient()}>
				{(settings) => (
					<GradientFields
						session={props.session}
						settings={settings()}
						presets={props.gradientPresets}
						colourMenu={props.stopColour}
					/>
				)}
			</Match>
			<Match when={props.kind === "picture" && layoutShown()}>
				{(layout) => (
					<PictureFields
						session={props.session}
						layout={layout()}
						textures={props.textures}
						onInsert={props.onInsert}
					/>
				)}
			</Match>
			<Match when={props.kind === "pattern" && patternShown()}>
				{(pattern) => (
					<PatternFields
						session={props.session}
						pattern={pattern()}
						foregroundMenu={props.foreground}
						backgroundMenu={props.background}
					/>
				)}
			</Match>
		</Switch>
	);
}
