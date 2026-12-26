import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { setProblem } from "./document.ts";
import { newDocumentPackage } from "./new-document.ts";
import { withNormalSettings } from "./normal-style.ts";
import { openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { type GivenSettings, givenSettings } from "./paragraph-arguments.ts";

/** Where the paragraph settings of new documents are in the tool's scratch storage. */
const PATH = "new-documents/paragraph.json";

/** The scratch storage of this device, or undefined for a session that keeps nothing. */
let scratch: HeadlessPlatform["scratch"] | undefined;
/** The paragraph settings that new documents have in Normal, where they are not the usual ones. */
let settings: GivenSettings = {};

/** The settings that a kept file holds. Throws when it holds none. */
function readSettings(data: ArrayBuffer): GivenSettings {
	const kept: unknown = JSON.parse(new TextDecoder().decode(data));
	if (typeof kept !== "object" || kept === null) throw new Error("The file holds no settings");
	return givenSettings({ ...kept }, { lineSpacing: null, mirrorIndents: null });
}

/** Takes up what this device keeps for new documents, or the usual look where that is nothing or cannot be read. */
export async function loadNewDocumentDefaults(
	platform: HeadlessPlatform | undefined,
): Promise<void> {
	scratch = platform?.scratch;
	settings = {};
	try {
		const data = await scratch?.read(PATH);
		if (data) settings = readSettings(data);
	} catch {
		settings = {};
	}
}

/** Has new documents start with paragraph settings in Normal, on this device from now on. */
export async function keepParagraphDefault(chosen: GivenSettings): Promise<void> {
	settings = chosen;
	const data = new TextEncoder().encode(JSON.stringify(chosen));
	await scratch?.write(PATH, data).catch(() => setProblem(t("problem.default-not-kept")));
}

/** The package of a new document with the look that this device keeps for them. */
export function startedPackage(): OfficePackage {
	const pack = newDocumentPackage();
	if (Object.keys(settings).length === 0) return pack;
	return withNormalSettings(openDocument(pack), settings);
}
