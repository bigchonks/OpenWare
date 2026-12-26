import type { t } from "../text.ts";
import type { XmlElement } from "./xml.ts";

/** An effect that a gallery offers. */
export interface EffectPreset {
	/** As commands take it, such as Offset: Bottom Right. */
	readonly name: string;
	readonly element: XmlElement;
	/** Its name in the interface's language. */
	label(): string;
}

/** Presets that a gallery shows under a name, in rows. */
export interface PresetGroup {
	readonly label: Parameters<typeof t>[0];
	readonly rows: readonly (readonly EffectPreset[])[];
}

/** A group of presets, `columns` in a row. */
export function presetGroup(
	label: PresetGroup["label"],
	presets: readonly EffectPreset[],
	columns: number,
): PresetGroup {
	const count = Math.ceil(presets.length / columns);
	const rows = Array.from({ length: count }, (_, row) =>
		presets.slice(row * columns, (row + 1) * columns),
	);
	return { label, rows };
}
