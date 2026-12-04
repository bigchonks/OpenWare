import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OPENWARE_STYLES, openwareStylesPlugin } from "../src/index.ts";

const TOOL = "/repo/tools/demo";

function transform(id: string, code = "render();\n"): string | null {
	const plugin = openwareStylesPlugin(TOOL);
	const hook = plugin.transform;
	if (typeof hook !== "function") throw new Error("No transform hook");
	const result = hook.call({} as never, code, id) as { code: string } | null;
	return result === null ? null : result.code;
}

describe("Openware stylesheet", () => {
	it("is imported first in the tool's entry, on its first line", () => {
		expect(transform(join(TOOL, "src/main.tsx"))).toBe(`import "${OPENWARE_STYLES}";render();\n`);
	});

	it("is left out of every other module", () => {
		expect(transform(join(TOOL, "src/app/frame.tsx"))).toBeNull();
		expect(transform("/repo/tools/other/src/main.tsx")).toBeNull();
	});
});
