import { toKebab, toPascal } from "../names.ts";

export type Files = Record<string, string>;

function title(name: string): string {
	const text = toKebab(name).replaceAll("-", " ");
	return text.charAt(0).toUpperCase() + text.slice(1);
}

function panel(component: string, feature: string): string {
	return `export function ${component}() {
	return (
		<section class="${toKebab(component)}" aria-labelledby="${feature}-heading">
			<h2 id="${feature}-heading">${title(feature)}</h2>
		</section>
	);
}
`;
}

function panelTest(component: string, feature: string): string {
	return `import { render, screen } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import { ${component} } from "./${toKebab(component)}.tsx";

describe("${component}", () => {
	it("shows its heading", () => {
		render(() => <${component} />);
		expect(screen.getByRole("heading", { name: "${title(feature)}" })).toBeTruthy();
	});
});
`;
}

/** Files for `suite new feature`, relative to the feature directory. */
export function featureFiles(feature: string): Files {
	const component = `${toPascal(feature)}Panel`;
	const file = toKebab(component);
	return {
		"index.ts": `export { ${component} } from "./ui/${file}.tsx";\n`,
		[`ui/${file}.tsx`]: panel(component, feature),
		[`ui/${file}.test.tsx`]: panelTest(component, feature),
	};
}

/** Files for `suite new logic`, relative to the feature directory. */
export function logicFiles(name: string): Files {
	const file = toKebab(name);
	return {
		[`logic/${file}.ts`]: `export function ${name}(input: string): string {
	return input;
}
`,
		[`logic/${file}.test.ts`]: `import { describe, expect, it } from "vitest";
import { ${name} } from "./${file}.ts";

describe("${name}", () => {
	it("returns its input", () => {
		expect(${name}("input")).toBe("input");
	});
});
`,
	};
}

/** Files for `suite new component`, relative to the feature directory. */
export function componentFiles(name: string): Files {
	const file = toKebab(name);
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

/** Files for `suite new crate`, relative to the crate directory. */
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
