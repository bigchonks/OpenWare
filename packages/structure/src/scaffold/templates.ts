import { toCamel, toPascal } from "../names.ts";

export type Files = Record<string, string>;

function title(feature: string): string {
	const text = feature.replaceAll("-", " ");
	return text.charAt(0).toUpperCase() + text.slice(1);
}

function panel(component: string, file: string, feature: string): string {
	return `export function ${component}() {
	return (
		<section class="${file}" aria-labelledby="${feature}-heading">
			<h2 id="${feature}-heading">${title(feature)}</h2>
		</section>
	);
}
`;
}

function panelTest(component: string, file: string, feature: string): string {
	return `import { render, screen } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import { ${component} } from "./${file}.tsx";

describe("${component}", () => {
	it("shows its heading", () => {
		render(() => <${component} />);
		expect(screen.getByRole("heading", { name: "${title(feature)}" })).toBeTruthy();
	});
});
`;
}

// Each template derives the export from the kebab-case file name, as the checker does.

/** Files for `openware new feature`, relative to the feature directory. */
export function featureFiles(feature: string): Files {
	const file = `${feature}-panel`;
	const component = toPascal(file);
	return {
		"index.ts": `export { ${component} } from "./ui/${file}.tsx";\n`,
		[`ui/${file}.tsx`]: panel(component, file, feature),
		[`ui/${file}.test.tsx`]: panelTest(component, file, feature),
	};
}

/** What the logic test imports from vitest. A logic function with one of these names would clash. */
export const LOGIC_TEST_IMPORTS = ["describe", "expect", "it"];

/** Files for `openware new logic`, relative to the feature directory. */
export function logicFiles(file: string): Files {
	const name = toCamel(file);
	return {
		[`logic/${file}.ts`]: `export function ${name}(input: string): string {
	return input;
}
`,
		[`logic/${file}.test.ts`]: `import { ${LOGIC_TEST_IMPORTS.join(", ")} } from "vitest";
import { ${name} } from "./${file}.ts";

describe("${name}", () => {
	it("returns its input", () => {
		expect(${name}("input")).toBe("input");
	});
});
`,
	};
}

/** Files for `openware new component`, relative to the feature directory. */
export function componentFiles(file: string): Files {
	const name = toPascal(file);
	return {
		[`ui/${file}.tsx`]: `export function ${name}() {
	return <div class="${file}" />;
}
`,
		[`ui/${file}.test.tsx`]: `import { render } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import { ${name} } from "./${file}.tsx";

describe("${name}", () => {
	it("renders", () => {
		const { container } = render(() => <${name} />);
		expect(container.querySelector(".${file}")).not.toBeNull();
	});
});
`,
	};
}

/** Files for `openware new crate`, relative to the crate directory. */
export function crateFiles(name: string): Files {
	return {
		"Cargo.toml": `[package]
name = "${name}"
version = "0.1.0"
edition.workspace = true
license.workspace = true
publish.workspace = true

[lib]
crate-type = ["cdylib", "rlib"]

[dependencies]
wasm-bindgen = { workspace = true }

[lints]
workspace = true
`,
		"src/lib.rs": "#![forbid(unsafe_code)]\n",
	};
}
