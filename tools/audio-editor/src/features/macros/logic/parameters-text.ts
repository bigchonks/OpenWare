/** A step's parameters as the Steps list and the Parameters box write them: each name=value, the value as JSON, such as start=0 format="mp3". */
export function parametersText(args: Readonly<Record<string, unknown>>): string {
	return Object.entries(args)
		.map(([name, value]) => `${name}=${JSON.stringify(value)}`)
		.join(" ");
}
