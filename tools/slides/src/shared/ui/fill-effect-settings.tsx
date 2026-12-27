import { type JSX, Match, Switch } from "solid-js";
import type { FillEditor } from "../../model/fill-editor.ts";
import type { Session } from "../../model/session.ts";
import { t } from "../../text.ts";
import { GradientFields } from "./gradient-fields.tsx";
import { PatternFields } from "./pattern-fields.tsx";
import { PictureFields } from "./picture-fields.tsx";

/** The buttons of the settings that open menus, by what these offer, with their labels. */
const MENUS = {
	gradientPresets: "fill-effects.presets",
	stopColours: "fill.colour",
	textures: "fill.texture",
	foregrounds: "fill-effects.foreground",
	backgrounds: "fill-effects.background",
} as const;

export type FillEffectMenu = keyof typeof MENUS;

/** What a task pane shows for the gradient, picture or pattern that something is filled with. */
export function FillEffectSettings(props: {
	session: Session;
	/** What shows and changes the fill. */
	editor: FillEditor;
	kind: string | undefined;
	/** Draws the button that opens a menu. */
	menu: (name: FillEffectMenu, label: string) => JSX.Element;
	/** Asks for a picture to fill with. */
	onInsert: () => void;
}) {
	const menu = (name: FillEffectMenu) => props.menu(name, t(MENUS[name]));
	return (
		<Switch>
			<Match when={props.kind === "gradient" && props.editor.currentGradient()}>
				{(settings) => (
					<GradientFields
						session={props.session}
						editor={props.editor}
						settings={settings()}
						presets={menu("gradientPresets")}
						colourMenu={menu("stopColours")}
					/>
				)}
			</Match>
			<Match when={props.kind === "picture" && props.editor.layoutShown()}>
				{(layout) => (
					<PictureFields
						layout={layout()}
						canTurn={props.editor.canTurn}
						textures={menu("textures")}
						onChange={(settings) => props.editor.setPicture(props.session, settings)}
						onInsert={props.onInsert}
					/>
				)}
			</Match>
			<Match when={props.kind === "pattern" && props.editor.patternShown()}>
				{(pattern) => (
					<PatternFields
						pattern={pattern()}
						foregroundMenu={menu("foregrounds")}
						backgroundMenu={menu("backgrounds")}
						onChoose={(name) => props.editor.fillWithPattern(props.session, { pattern: name })}
					/>
				)}
			</Match>
		</Switch>
	);
}
