import type { Drawing } from "./drawing.ts";
import { pathData } from "./outline-path.ts";
import { presetOutline } from "./preset-outline.ts";

/** What of an object tells the outline that its picture is cut to. */
type Outlined = Pick<Drawing, "geometry" | "adjustments" | "width" | "height" | "crop">;

function filledPaths(shape: Outlined, preset: string): string[] {
	const parts = presetOutline({ ...shape, preset }).filter(({ isFilled }) => isFilled);
	return parts.map(({ path }) => pathData(path));
}

/** The paths that an object's picture shows within, or none for one that fills its frame as it is. */
export function pictureOutline(object: Outlined): string[] {
	const isCropped = Object.values(object.crop).some((share) => share !== 0);
	if (object.geometry === "rect" && !isCropped) return [];
	const paths = filledPaths(object, object.geometry);
	return paths.length === 0 ? filledPaths(object, "rect") : paths;
}
