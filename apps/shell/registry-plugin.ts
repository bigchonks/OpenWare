import { resolve } from "node:path";
import { loadRegistry } from "@suite/structure/manifests";
import type { Plugin } from "vite";

const VIRTUAL_ID = "virtual:suite-registry";
const RESOLVED_ID = `\0${VIRTUAL_ID}`;
const REPO_ROOT = resolve(import.meta.dirname, "../..");

/** Builds the tool registry from tool.yaml and projects.yaml. SUITE_TEST_TOOLS=1 adds security test fixtures. */
export function registryPlugin(): Plugin {
	const withFixtures = process.env.SUITE_TEST_TOOLS === "1";
	return {
		name: "suite-registry",
		resolveId: (id) => (id === VIRTUAL_ID ? RESOLVED_ID : undefined),
		load(id) {
			if (id !== RESOLVED_ID) return undefined;
			const registry = loadRegistry(
				REPO_ROOT,
				withFixtures
					? {
							extraToolRoots: ["tests/security/tools"],
							extraProjectsFile: "tests/security/projects.yaml",
						}
					: {},
			);
			const tools = registry.tools.map(({ dir: _dir, ...tool }) => tool);
			return `export default ${JSON.stringify(tools)};`;
		},
	};
}
