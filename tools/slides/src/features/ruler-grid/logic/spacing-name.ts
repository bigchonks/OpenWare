/** How far a spacing in a file may be from the choice it was made with, in points, as files round it. */
const ROUNDING = 0.01;

/** The name of the choice that a grid's spacing is, or undefined where it is none of them. Lengths are points. */
export function spacingName<Name extends string>(
	spacing: number,
	choices: Readonly<Record<Name, number>>,
): Name | undefined {
	const names = Object.keys(choices) as Name[];
	return names.find((name) => Math.abs(choices[name] - spacing) <= ROUNDING);
}
