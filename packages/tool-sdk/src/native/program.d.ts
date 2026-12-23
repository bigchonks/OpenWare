declare module "native-program" {
	/** Loads the WebAssembly and runs the program's `main`. */
	export default function program(options: { module_or_path: string }): Promise<unknown>;
}

declare module "native-program-wasm" {
	const url: string;
	export default url;
}
