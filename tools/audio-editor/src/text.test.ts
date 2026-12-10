import { PSEUDO, pseudo, SOURCE, setLanguage } from "@openware/tool-sdk/text";
import { afterEach, describe, expect, test } from "vitest";
import { t, translate } from "./text.ts";

const noCatalog = () => Promise.reject(new Error("no catalog is fetched in these tests"));

describe("translate", () => {
	afterEach(() => setLanguage(SOURCE, noCatalog));

	test("shows the model's English names as they are in English", () => {
		expect(translate("Amplify")).toBe("Amplify");
		expect(translate("Undo Applied effect: Amplify")).toBe("Undo Applied effect: Amplify");
		expect(translate("tone")).toBe("tone");
	});

	test("takes a name, and the names made from it, from the catalog", async () => {
		await setLanguage(PSEUDO, noCatalog);
		expect(translate("Amplify")).toBe(pseudo("Amplify"));
		expect(translate("Repeat Amplify")).toBe(t("Repeat {name}", { name: pseudo("Amplify") }));
		const applied = t("Applied effect: {name}", { name: pseudo("Amplify") });
		expect(translate("Undo Applied effect: Amplify")).toBe(t("Undo {name}", { name: applied }));
	});

	test("leaves a name the catalog lacks, such as a track's, as it is", async () => {
		await setLanguage(PSEUDO, noCatalog);
		expect(translate("tone")).toBe("tone");
		expect(translate("Repeat tone")).toBe("Repeat tone");
	});
});
