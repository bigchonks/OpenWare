import { For, type JSX, Show } from "solid-js";
import {
	type ImageLayout,
	TILE_ALIGNMENTS,
	TILE_MIRRORS,
	type TileAlignment,
	type TileSettings,
} from "../../../model/image-layout.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { t } from "../../../text.ts";
import { TILE_RANGE } from "../state.ts";
import { TransparencySetting } from "./transparency-setting.tsx";

type Settings = Readonly<Record<string, unknown>>;

const PERCENT = { name: "percent", points: 1, step: 1 } as const;

const ALIGNMENTS = Object.keys(TILE_ALIGNMENTS) as readonly TileAlignment[];

/** How an image repeats. */
function TileFields(props: { tile: TileSettings; set: (settings: Settings) => void }) {
	const commit = (name: string) => (value: number | undefined) => {
		if (value !== undefined) props.set({ [name]: value });
	};
	return (
		<>
			<For each={["offsetX", "offsetY"] as const}>
				{(name) => (
					<NumberField
						label={t(`tile.${name}`)}
						value={props.tile[name]}
						{...TILE_RANGE.offset}
						unit={lengthUnit(navigator.language)}
						onCommit={commit(name)}
					/>
				)}
			</For>
			<For each={["scaleX", "scaleY"] as const}>
				{(name) => (
					<NumberField
						label={t(`tile.${name}`)}
						value={props.tile[name]}
						{...TILE_RANGE.scale}
						unit={PERCENT}
						onCommit={commit(name)}
					/>
				)}
			</For>
			<ChoiceField
				label={t("tile.alignment")}
				value={props.tile.alignment}
				choices={ALIGNMENTS.map((value) => ({ value, label: t(`tile-alignment.${value}`) }))}
				onChange={(alignment) => props.set({ alignment })}
			/>
			<ChoiceField
				label={t("tile.mirror")}
				value={props.tile.mirror}
				choices={TILE_MIRRORS.map((value) => ({ value, label: t(`tile-mirror.${value}`) }))}
				onChange={(mirror) => props.set({ mirror })}
			/>
		</>
	);
}

/** The settings of a picture or texture fill. `textures` is the button that opens the textures, and `onInsert` asks for a picture. */
export function PictureFields(props: {
	session: Session;
	layout: ImageLayout;
	textures: JSX.Element;
	onInsert: () => void;
}) {
	const set = (settings: Settings) => runCommand(props.session, "shape.fill-picture", settings);
	return (
		<>
			<div>
				<button type="button" onClick={() => props.onInsert()}>
					{t("fill-effects.insert")}
				</button>
			</div>
			{props.textures}
			<TransparencySetting
				value={props.layout.transparency}
				onCommit={(transparency) => set({ transparency })}
			/>
			<CheckField
				label={t("fill-effects.tile")}
				checked={props.layout.tile !== null}
				onChange={(tile) => set({ tile })}
			/>
			<Show when={props.layout.tile}>{(tile) => <TileFields tile={tile()} set={set} />}</Show>
			<CheckField
				label={t("fill-effects.rotate-with-shape")}
				checked={props.layout.turns}
				onChange={(rotateWithShape) => set({ rotateWithShape })}
			/>
		</>
	);
}
