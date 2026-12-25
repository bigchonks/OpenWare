type Settings = Readonly<Record<string, unknown>>;

/** The settings that set the same side of an object, of which the last one typed counts. */
const WIDTH = ["width", "relativeWidth", "widthRelativeTo", "scaleWidth"];
const HEIGHT = ["height", "relativeHeight", "heightRelativeTo", "scaleHeight"];

/** The settings that some others take the place of. */
function replacedBy(changed: Settings, keepsRatio: boolean): string[] {
	const sets = (names: readonly string[]) => names.some((name) => Object.hasOwn(changed, name));
	if (changed.reset === true) return [...WIDTH, ...HEIGHT, "rotation"];
	const replaced = [...(sets(WIDTH) ? WIDTH : []), ...(sets(HEIGHT) ? HEIGHT : [])];
	return keepsRatio && replaced.length > 0 ? [...WIDTH, ...HEIGHT] : replaced;
}

/** What is typed in the dialog once more is, without the earlier settings that this takes the place of. */
export function withSetting(typed: Settings, changed: Settings, keepsRatio: boolean): Settings {
	const replaced = new Set(replacedBy(changed, keepsRatio));
	const kept = Object.entries(typed).filter(([name]) => !replaced.has(name));
	return { ...Object.fromEntries(kept), ...changed };
}
