import { type Environment, isEnvironment, TOOL_ID } from "./release.ts";

/** One hosted environment: the shell's origin and the pattern for its tool origins. */
export interface EnvironmentConfig {
	name: Environment;
	shell_origin: string;
	/** For example https://{tool}.tools.example. {tool} is replaced by the tool id. */
	tools_origin: string;
}

const PLACEHOLDER = "{tool}";

function parseOne(value: unknown): EnvironmentConfig {
	const entry = (value ?? {}) as Record<string, unknown>;
	const { name, shell_origin: shell, tools_origin: tools } = entry;
	if (typeof name !== "string" || !isEnvironment(name)) throw new Error("Unknown environment");
	if (typeof shell !== "string" || new URL(shell).origin !== shell)
		throw new Error(`${name}: shell_origin must be an origin`);
	if (typeof tools !== "string" || tools.split(PLACEHOLDER).length !== 2)
		throw new Error(`${name}: tools_origin must contain ${PLACEHOLDER} once`);
	return { name, shell_origin: shell, tools_origin: tools };
}

/** Parses the ENVIRONMENTS setting: a list of environment configs, or that list as JSON. */
export function parseEnvironments(setting: unknown): EnvironmentConfig[] {
	const parsed: unknown = typeof setting === "string" ? JSON.parse(setting) : setting;
	if (!Array.isArray(parsed)) throw new Error("ENVIRONMENTS must be a JSON list");
	return parsed.map(parseOne);
}

export function environmentForShell(
	configs: EnvironmentConfig[],
	url: URL,
): EnvironmentConfig | undefined {
	return configs.find((config) => config.shell_origin === url.origin);
}

export function toolForOrigin(
	configs: EnvironmentConfig[],
	url: URL,
): { config: EnvironmentConfig; tool: string } | undefined {
	for (const config of configs) {
		const [prefix = "", suffix = ""] = config.tools_origin.split(PLACEHOLDER);
		const origin = url.origin;
		if (!origin.startsWith(prefix) || !origin.endsWith(suffix)) continue;
		const tool = origin.slice(prefix.length, origin.length - suffix.length);
		if (TOOL_ID.test(tool)) return { config, tool };
	}
	return undefined;
}

export function toolOrigin(config: EnvironmentConfig, tool: string): string {
	return config.tools_origin.replace(PLACEHOLDER, tool);
}

/** The tool origin pattern as a CSP source, such as https://*.tools.example. */
export function toolsSource(config: EnvironmentConfig): string {
	return config.tools_origin.replace(PLACEHOLDER, "*");
}
