import { afterAll, describe, expect, it } from "vitest";
import { cleanupRepos, exampleRepo } from "./helpers.ts";

const PROJECT = `  - id: beta
    kind: native
    paths: [tools/beta/**]
    emission_share: 0
    spec: product/spec/beta.yaml
    allowed_packages: []
`;

/** The layer findings for a native tool, beta, holding `files`, as `file: rule` lines. */
function layerFindings(files: Record<string, string>): string[] {
	const repo = exampleRepo();
	repo.edit("product/projects.yaml", (text) => `${text.trimEnd()}\n${PROJECT}`);
	for (const [path, content] of Object.entries(files))
		repo.write(`tools/beta/src/${path}`, content);
	return repo
		.findings()
		.filter((found) => ["rust-layer", "cross-feature-import"].includes(found.rule))
		.map((found) => `${found.file.replace("tools/beta/src/", "")}: ${found.rule}`);
}

afterAll(cleanupRepos);

describe("the layers of a native tool", () => {
	it("keep interface code, features and the app out of the model", () => {
		const found = layerFindings({
			"model/state.rs": "use eframe::egui::Ui;\nuse crate::features::fades::Fade;\n",
			"model/session.rs": "use crate::shared::json::Json;\n// egui is named in a comment only\n",
		});
		// eframe and egui in one path are two names the model may not use.
		expect(found).toEqual([
			"model/state.rs: rust-layer",
			"model/state.rs: rust-layer",
			"model/state.rs: rust-layer",
		]);
	});

	it("keep the app and features out of shared, which may hold interface code", () => {
		const found = layerFindings({
			"shared/drag.rs": "use eframe::egui::Response;\n",
			"shared/mix.rs": "use crate::app::commands;\n",
		});
		expect(found).toEqual(["shared/mix.rs: rust-layer"]);
	});

	it("keep interface code out of the headless binary", () => {
		const found = layerFindings({
			"bin/headless.rs": "use beta::app::commands;\nuse openware_native::ui;\n",
		});
		expect(found).toEqual(["bin/headless.rs: rust-layer"]);
	});

	it("keep one feature from using another, by whatever its folder is called", () => {
		const found = layerFindings({
			"features/play-at-speed/mod.rs": "use crate::features::play_at_speed::slider;\n",
			"features/fades/mod.rs":
				"use crate::model::state::State;\nuse crate::features::clips::Clip;\n",
		});
		expect(found).toEqual(["features/fades/mod.rs: cross-feature-import"]);
	});
});
