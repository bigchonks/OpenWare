import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { readKeptFile, type Scratch, writeKeptFile } from "./kept-file.ts";
import { givenOptions } from "./option-arguments.ts";
import { changeOptions, type DeviceOptions, ownOptions, USUAL_OPTIONS } from "./options.ts";

/** Where the options are in the tool's scratch storage. */
const PATH = "options.json";

let scratch: Scratch;

/** One option as a kept file has it, or none where its value is none that it can have. */
function keptOption(name: string, value: unknown): Partial<DeviceOptions> {
	try {
		return givenOptions({ [name]: value });
	} catch {
		return {};
	}
}

/** Takes up the options that this device keeps. */
export async function loadOptions(platform: HeadlessPlatform | undefined): Promise<void> {
	scratch = platform?.scratch;
	const kept = Object.entries((await readKeptFile(scratch, PATH)) ?? {});
	const read = kept.map(([name, value]) => keptOption(name, value));
	changeOptions(Object.assign({}, USUAL_OPTIONS, ...read));
}

/** Has options hold from now on, on this device in later sessions too. */
export async function keepOptions(changed: Partial<DeviceOptions>): Promise<void> {
	const value = changeOptions({ ...ownOptions(), ...changed });
	await writeKeptFile(scratch, PATH, { value, problem: t("problem.options-not-kept") });
}
