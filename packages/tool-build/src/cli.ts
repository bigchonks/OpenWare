#!/usr/bin/env node
import { buildWasm } from "./wasm.ts";

const USAGE =
	"Usage: openware-tool wasm    Build the WebAssembly crates of the tool in the current directory";

const [command] = process.argv.slice(2);
if (command === "wasm") {
	try {
		const crates = buildWasm(process.cwd());
		console.log(
			crates.length === 0 ? "No crates to build" : `Built ${crates.map((c) => c.name).join(", ")}`,
		);
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	}
} else {
	console.error(USAGE);
	process.exitCode = 1;
}
