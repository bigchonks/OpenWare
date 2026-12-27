/** How far a picture's width may be from that of a scale, as a part of it. */
const NEAR = 0.005;

/** The scale that makes a picture as wide as it is shown, or Auto where none of the percentages does. */
export function scaleOf<Scale extends string>(
	shown: { readonly width: number },
	natural: { readonly width: number },
	scales: readonly (Scale | "Auto")[],
): Scale | "Auto" {
	const share = shown.width / natural.width;
	const isShown = (scale: string) => Math.abs(share / (Number.parseFloat(scale) / 100) - 1) < NEAR;
	return scales.find((scale) => scale !== "Auto" && isShown(scale)) ?? "Auto";
}
