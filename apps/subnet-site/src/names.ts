import type { SpecProject } from "./api.ts";

const SPELLINGS: Record<string, string> = {
	csv: "CSV",
	dtmf: "DTMF",
	eq: "EQ",
	gif: "GIF",
	pdf: "PDF",
	rms: "RMS",
	smartart: "SmartArt",
	wordart: "WordArt",
	"n-up": "N-up",
	"three-d": "3D",
};

/** The last part of an ID as a title: `press.click-and-type` reads "Click and type". */
function title(part: string): string {
	const whole = SPELLINGS[part];
	if (whole !== undefined) return whole;
	const words = part.split("-").map((word) => SPELLINGS[word] ?? word);
	const joined = words.join(" ");
	return joined.charAt(0).toUpperCase() + joined.slice(1);
}

export const appName = (id: string, project: SpecProject | undefined): string =>
	project?.name ?? title(id);

/** A feature's title, from its ID without the app's prefix. */
export const featureName = (id: string): string => title(id.slice(id.indexOf(".") + 1));

/** A criterion's title within its feature. */
export const criterionName = (featureId: string, id: string): string =>
	title(id.startsWith(`${featureId}.`) ? id.slice(featureId.length + 1) : id);

/** The feature a criterion belongs to: its ID without the last part. */
export const featureOfCriterion = (id: string): string => id.slice(0, id.lastIndexOf("."));
