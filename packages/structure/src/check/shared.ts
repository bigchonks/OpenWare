import { stem, toCamel } from "../names.ts";
import { collectImports, resolveImport } from "./resolve.ts";
import {
	type Context,
	code,
	type Finding,
	featureOf,
	finding,
	hasRole,
	type ToolFile,
} from "./types.ts";

/** Maps each file to the files that import it. */
function importersByFile(context: Context): Map<string, string[]> {
	const exists = (path: string) => context.byPath.has(path);
	const importers = new Map<string, string[]>();
	for (const [path, source] of context.sources) {
		for (const ref of collectImports(source)) {
			const target = resolveImport(path, ref.specifier, exists);
			if (target.kind !== "file" || !target.exists) continue;
			importers.set(target.path, [...(importers.get(target.path) ?? []), path]);
		}
	}
	return importers;
}

/** Features that use a shared file directly or through other shared files. */
function featuresUsing(
	context: Context,
	importers: Map<string, string[]>,
	path: string,
): Set<string> {
	const features = new Set<string>();
	const visited = new Set<string>([path]);
	const queue = [path];
	for (let current = queue.shift(); current !== undefined; current = queue.shift()) {
		for (const importer of importers.get(current) ?? []) {
			const feature = featureOf(importer);
			const file = context.byPath.get(importer);
			if (feature !== undefined && file?.role?.id !== "unit-test") {
				features.add(feature);
			} else if (file !== undefined && hasRole(file, "tool-shared") && !visited.has(importer)) {
				visited.add(importer);
				queue.push(importer);
			}
		}
	}
	return features;
}

function message(file: ToolFile, features: string[], minimum: number): string {
	const name = code(toCamel(stem(file.path)));
	const [only] = features;
	if (only === undefined) {
		return `${name} in ${code(file.path)} is not imported by any feature. Delete it, or move it into the feature that needs it.`;
	}
	if (features.length === 1) {
		const target = `tools/${file.tool}/src/features/${only}/logic/${stem(file.path)}.ts`;
		return `${name} is only imported by feature ${code(only)}; shared code must be used by at least ${minimum} features. Move it to ${code(target)}, together with its test.`;
	}
	return `${name} is imported by features ${features.map(code).join(", ")}; shared code must be used by at least ${minimum} features. Move it into the feature that uses it most.`;
}

export function checkShared(context: Context): Finding[] {
	const importers = importersByFile(context);
	return context.files.flatMap((file) => {
		const minimum = file.role?.minImportingFeatures;
		if (minimum === undefined) return [];
		const features = [...featuresUsing(context, importers, file.path)].sort();
		if (features.length >= minimum) return [];
		return [finding("shared-min-features", file.path, message(file, features, minimum))];
	});
}
