/** A unit a person reads lengths in. */
export interface LengthUnit {
	readonly name: "cm" | "in" | "pt";
	/** How many points it is long. */
	readonly points: number;
	/** What one press of a field's arrows adds, in the unit. */
	readonly step: number;
}

const POINTS_PER_INCH = 72;

/** The unit that lengths show in: inches where the browser's language is US English, centimetres elsewhere. */
export function lengthUnit(language: string): LengthUnit {
	return language.toLowerCase() === "en-us"
		? { name: "in", points: POINTS_PER_INCH, step: 0.1 }
		: { name: "cm", points: POINTS_PER_INCH / 2.54, step: 0.1 };
}
