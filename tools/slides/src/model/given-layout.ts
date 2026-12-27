import { choice, optionalFlag, optionalNumberFrom, transparencyOf } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import {
	type ImageLayout,
	type LayoutChoice,
	TILE_ALIGNMENTS,
	TILE_MIRRORS,
	type TileAlignment,
	type TileSettings,
	USUAL_TILE,
} from "./image-layout.ts";

/** The longest way that tiles can be moved, and how much smaller or larger than itself an image can be tiled, in percent. */
export const TILE_RANGE = {
	offset: { least: -4032, most: 4032 },
	scale: { least: 1, most: 1000 },
} as const;

/** What arguments change of how an image fills something. */
interface LayoutChange {
	readonly transparency: number | undefined;
	readonly isTiled: boolean | undefined;
	readonly tile: Partial<TileSettings>;
	readonly turns: boolean | undefined;
}

/** The settings of tiles, by the names that arguments give them. */
function givenTile(args: Arguments): Partial<TileSettings> {
	const range = (name: keyof TileSettings, { least, most }: { least: number; most: number }) => {
		const problem = name.startsWith("offset") ? "problem.range-points" : "problem.range";
		const value = optionalNumberFrom(args, name, { label: name, least, most, problem });
		return value === undefined ? {} : { [name]: value };
	};
	const alignments = Object.keys(TILE_ALIGNMENTS) as TileAlignment[];
	const alignment = choice(args, "alignment", { choices: alignments, usual: undefined });
	const mirror = choice(args, "mirror", { choices: TILE_MIRRORS, usual: undefined });
	return {
		...range("offsetX", TILE_RANGE.offset),
		...range("offsetY", TILE_RANGE.offset),
		...range("scaleX", TILE_RANGE.scale),
		...range("scaleY", TILE_RANGE.scale),
		...(alignment === undefined ? {} : { alignment }),
		...(mirror === undefined ? {} : { mirror }),
	};
}

/** Reads how an image is to lie. What the arguments leave out is undefined. */
export function givenLayout(args: Arguments): LayoutChange {
	return {
		transparency: args.transparency === undefined ? undefined : transparencyOf(args),
		isTiled: optionalFlag(args, "tile"),
		tile: givenTile(args),
		turns: optionalFlag(args, "rotateWithShape"),
	};
}

/** Whether a change leaves how an image lies as it is. */
export function isNoChange({ transparency, isTiled, tile, turns }: LayoutChange): boolean {
	const asked = [transparency, isTiled, turns, ...Object.values(tile)];
	return asked.every((each) => each === undefined);
}

/** How an image lies once what is asked for is changed. */
export function changedLayout(
	now: Pick<ImageLayout, "transparency" | "tile" | "turns">,
	{ transparency, isTiled, tile, turns }: LayoutChange,
): LayoutChoice {
	const hasTiles = isTiled ?? now.tile !== null;
	return {
		transparency: transparency ?? now.transparency,
		tile: hasTiles ? { ...USUAL_TILE, ...now.tile, ...tile } : null,
		turns: turns ?? now.turns,
	};
}
