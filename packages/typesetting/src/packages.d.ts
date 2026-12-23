declare module "hyphen/*" {
	const patterns: {
		readonly hyphenateSync: (text: string, options: { hyphenChar: string }) => string;
	};
	export default patterns;
}
