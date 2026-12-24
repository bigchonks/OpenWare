// The builder (packages/tool-build/src/native-page.ts) points these at the tool's program.
import program from "native-program";
import wasm from "native-program-wasm";
import { connect } from "../connect.ts";
import { trackSession } from "../headless/index.ts";
import { nativeSession, startNative } from "./page.ts";

function element<T extends HTMLElement>(id: string): T {
	return document.getElementById(id) as T;
}

/** Says in the page's place that the tool does not run, as with a program that failed. */
function fail(problem: unknown): void {
	const shown = element("problem");
	shown.textContent = `This app could not start. ${problem instanceof Error ? problem.message : String(problem)}`;
	shown.hidden = false;
}

try {
	const openware = await connect();
	const page = await startNative(openware, element("tool"), element("controls"), () =>
		program({ module_or_path: wasm }),
	);
	const session = await nativeSession(page);
	if (session !== undefined) trackSession(session);
} catch (problem) {
	fail(problem);
}
