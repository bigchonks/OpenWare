type Settings = Readonly<Record<string, unknown>>;

/** Settings without those that are left blank: nothing, "" or the number of an emptied box. */
export function givenOnly(settings: Settings): Settings {
	const isGiven = (value: unknown) => value !== undefined && value !== "" && !Number.isNaN(value);
	return Object.fromEntries(Object.entries(settings).filter(([, value]) => isGiven(value)));
}
