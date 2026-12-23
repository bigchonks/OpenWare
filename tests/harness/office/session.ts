import { readFileSync } from "node:fs";
import { expect } from "vitest";
import type { HeadlessSession } from "../../../packages/tool-sdk/src/headless/index.ts";

// What the tests of the Office editors ask of a session in the same way: the values a dialog
// shows, the problem a call meets, a feature's settings criterion, and numbers within a tolerance.

type Tool = HeadlessSession<{ readonly problem: string | null }>;

/** The values a command's dialog shows as it opens, then after typing `settings` into it (dialog.settings). */
export async function dialogSettings(
	tool: Tool,
	command: string,
	settings?: Readonly<Record<string, unknown>>,
): Promise<Record<string, unknown>> {
	const args = settings === undefined ? { command } : { command, settings };
	return (await tool.run("dialog.settings", args)) as Record<string, unknown>;
}

/** Runs `action`, which meets a problem, and returns the problem the alert then shows (state().problem). */
export async function problemAfter(tool: Tool, action: () => Promise<unknown>): Promise<string> {
	await action().catch(() => undefined);
	return tool.state().problem ?? "";
}

/** Expects a number to be within `tolerance` of `expected`; `label` names it in the failure. */
export function expectNear(
	actual: number | undefined,
	expected: number,
	tolerance: number,
	label: string,
): void {
	expect(actual, label).toBeDefined();
	expect(
		Math.abs((actual ?? Number.NaN) - expected),
		`${label}: ${actual}, not ${expected} within ${tolerance}`,
	).toBeLessThanOrEqual(tolerance);
}

// Settings

type SettingValue = number | string | boolean;

/** A setting as the spec lists it: the value its dialog opens with, and a number's range or a choice's options. */
interface Setting {
	default: SettingValue;
	min?: number;
	max?: number;
	options?: string[];
}

interface CommandSettings {
	command: string;
	settings: Record<string, Setting>;
}

/** The spec's settings of each of a feature's commands, which the harness writes for a validation run (OPENWARE_SETTINGS). */
function specSettings(feature: string): CommandSettings[] {
	const path = process.env.OPENWARE_SETTINGS;
	if (!path) {
		throw new Error(
			"OPENWARE_SETTINGS is not set: run the validation tests through the harness, which writes the spec's settings for them",
		);
	}
	const all = JSON.parse(readFileSync(path, "utf8")) as Record<string, CommandSettings[]>;
	const found = all[feature];
	if (!found) throw new Error(`The spec lists no settings for ${feature}`);
	return found;
}

/** A value the setting allows other than its default, or undefined when the spec gives it no range or options. */
function anotherValue(setting: Setting): SettingValue | undefined {
	if (typeof setting.default === "boolean") return !setting.default;
	if (setting.options) return setting.options.find((option) => option !== setting.default);
	if (setting.min === undefined || setting.max === undefined) return undefined;
	return setting.default === setting.max ? setting.min : setting.max;
}

/** Whether a dialog shows `expected`: a number within a millionth, anything else as it reads. */
function shows(actual: unknown, expected: SettingValue): boolean {
	if (typeof actual === "number" && typeof expected === "number") {
		return Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected));
	}
	return String(actual) === String(expected);
}

/**
 * A feature's settings criterion, with the document and selection `tool` has: the dialog of
 * each of the feature's commands opens with the defaults the spec lists, and shows another value
 * each setting allows once it is typed in (dialog.settings).
 */
export async function expectSettings(tool: Tool, feature: string): Promise<void> {
	for (const { command, settings } of specSettings(feature)) {
		const opened = await dialogSettings(tool, command);
		for (const [name, setting] of Object.entries(settings)) {
			expect(
				shows(opened[name], setting.default),
				`${command} opens with ${name} at ${JSON.stringify(opened[name])}, the spec's default is ${JSON.stringify(setting.default)}`,
			).toBe(true);
			const value = anotherValue(setting);
			if (value === undefined) continue;
			const typed = await dialogSettings(tool, command, { [name]: value });
			expect(
				shows(typed[name], value),
				`${command} shows ${name} at ${JSON.stringify(typed[name])} after it is set to ${JSON.stringify(value)}`,
			).toBe(true);
		}
	}
}
