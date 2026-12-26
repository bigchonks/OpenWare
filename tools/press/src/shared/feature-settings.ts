/** The OpenType features of some tags, such as "kern liga", as font-feature-settings names them. */
export function featureSettings(features: string): string {
	if (features === "") return "normal";
	return features
		.split(" ")
		.map((tag) => `"${tag}"`)
		.join(", ");
}
