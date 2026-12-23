/**
 * The bytes of one of this package's files: from disk in Node, from the app's own address in a
 * browser, and from the address itself in agent.mjs, which holds the files packed
 * (packages/tool-build/src/agent-build.ts).
 */
export async function readFile(url: URL): Promise<Uint8Array<ArrayBuffer>> {
	if (url.protocol === "file:") {
		const fs = process.getBuiltinModule("node:fs/promises");
		return new Uint8Array(await fs.readFile(url));
	}
	const response = await fetch(url);
	if (!response.ok || response.body === null) {
		throw new Error(`${url.pathname} could not be loaded (${response.status}).`);
	}
	const body =
		url.protocol === "data:"
			? response.body.pipeThrough(new DecompressionStream("gzip"))
			: response.body;
	return new Uint8Array(await new Response(body).arrayBuffer());
}
