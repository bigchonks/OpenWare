import type { PressOptions } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { option } from "./options.ts";
import { POINTS_PER_CENTIMETRE } from "./units.ts";

/** A unit that dialogs and the ruler show lengths in. */
interface LengthUnit {
	/** The points in one. */
	readonly points: number;
	/** How far one step of a box goes, in the unit. */
	readonly step: number;
	/** How many lie between two numbers of the ruler. */
	readonly apart: number;
	/** The points that the markers of the ruler snap to. */
	readonly snap: number;
}

const UNITS: Readonly<Record<PressOptions["unit"], LengthUnit>> = {
	Inches: { points: 72, step: 0.1, apart: 1, snap: 9 },
	Centimetres: {
		points: POINTS_PER_CENTIMETRE,
		step: 0.1,
		apart: 1,
		snap: POINTS_PER_CENTIMETRE / 4,
	},
	Millimetres: {
		points: POINTS_PER_CENTIMETRE / 10,
		step: 1,
		apart: 10,
		snap: POINTS_PER_CENTIMETRE / 4,
	},
	Points: { points: 1, step: 1, apart: 36, snap: 6 },
	Picas: { points: 12, step: 0.5, apart: 6, snap: 6 },
};

/** The unit that lengths show in, with the sign after them. */
export function lengthUnit(): LengthUnit & { readonly sign: string } {
	const unit = option("unit");
	return { ...UNITS[unit], sign: t(`units.${unit}`) };
}

/** A length in the unit shown, to two decimals, such as 2.54 or 21. */
export function inUnits(points: number): number {
	return Number((points / lengthUnit().points).toFixed(2));
}

/** A length with the sign of its unit, always with two decimals, such as 5.00 cm. */
export function lengthText(points: number): string {
	const { points: size, sign } = lengthUnit();
	return t("ruler.length", { length: (points / size).toFixed(2), unit: sign });
}

/** A limit of a length in the unit shown, cut to two decimals. Its unit counts with four digits, so that a limit told is never past the one that is kept. */
export function limitInUnits(points: number): number {
	const size = Number(lengthUnit().points.toPrecision(4));
	return Math.trunc((points / size) * 100) / 100;
}

/** The problem with a length that is not from `least` to `most` points. */
export function measurementProblem(least: number, most: number): string {
	const limits = { least: limitInUnits(least), most: limitInUnits(most), unit: lengthUnit().sign };
	return t("problem.measurement-between", limits);
}
