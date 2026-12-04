import { afterEach, describe, expect, it, vi } from "vitest";
import type { LedgerRecord } from "./api.ts";
import { createLedgerPages, describeRecord, isOldestPage } from "./ledger.ts";

const record = (kind: LedgerRecord["kind"], body: Record<string, unknown>): LedgerRecord => ({
	seq: 0,
	kind,
	round: 1,
	body,
	prev_hash: "",
	hash: "",
	signature: "",
	signer: "",
});

describe("describeRecord", () => {
	it("describes each kind", () => {
		expect(
			describeRecord(
				record("submission", {
					submission_id: "abc",
					project: "pdf-toolkit",
					hotkey: "5F",
					status: "scored",
					submission_score: 0.5,
				}),
			),
		).toBe("Submission abc, pdf-toolkit by 5F: scored, score 0.500");
		expect(
			describeRecord(
				record("submission", { project: "p", hotkey: "h", status: "invalid", code: "MINER_SEAL" }),
			),
		).toBe("Invalid submission, p by h: MINER_SEAL");
		expect(
			describeRecord(
				record("submission", { submission_id: "abc", project: "p", hotkey: "h", status: "failed" }),
			),
		).toBe("Submission abc, p by h: failed, score -");
		expect(
			describeRecord(
				record("merge", {
					submission_id: "abc",
					project: "p",
					commit: "0123456789",
					criteria: ["a"],
					bugs: [],
				}),
			),
		).toBe("Merged abc into p as 01234567, 1 criteria and 0 bugs");
		expect(describeRecord(record("round", { merged: { p: "abc" } }))).toBe(
			"Round finalized, 1 merges",
		);
		expect(describeRecord(record("control", { action: "pause", target: "p", reason: "x" }))).toBe(
			"Owner control pause p: x",
		);
		const ownerMerge = {
			action: "owner_merge",
			target: "p",
			reason: "foundation",
			commit: "abcdef0123456789",
			criteria: ["p.a", "p.b"],
			bugs: [],
		};
		expect(describeRecord(record("control", ownerMerge))).toBe(
			"Owner merge into p as abcdef01, 2 criteria and 0 bugs: foundation",
		);
	});
});

describe("isOldestPage", () => {
	it.each([
		[-1, 0, true],
		[49, 0, true],
		[50, 0, false],
		[50, 1, true],
		[120, 1, false],
		[120, 2, true],
	])("with head %s, page %s: %s", (head, back, oldest) => {
		expect(isOldestPage(head, back)).toBe(oldest);
	});
});

describe("createLedgerPages", () => {
	const coordinator = { baseUrl: "http://coordinator.test", token: "", service: "coordinator" };
	let head = 0;

	/** A ledger holding records 0 to `head`, answering as the coordinator does. */
	function serveLedger() {
		const fetchMock = vi.fn(async (url: string) => {
			const { pathname, searchParams } = new URL(url);
			if (pathname === "/v1/ledger/head") return Response.json({ seq: head });
			const after = Number(searchParams.get("after"));
			const limit = Number(searchParams.get("limit"));
			const seqs = Array.from({ length: limit }, (_, index) => after + 1 + index);
			return Response.json(seqs.filter((seq) => seq <= head).map((seq) => ({ seq })));
		});
		vi.stubGlobal("fetch", fetchMock);
		return fetchMock;
	}

	const paths = (fetchMock: ReturnType<typeof serveLedger>) =>
		fetchMock.mock.calls.map(([url]) => url.replace(coordinator.baseUrl, ""));

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("reads the newest records first and older pages behind them", async () => {
		head = 120;
		serveLedger();
		const load = createLedgerPages();
		const newest = await load(coordinator, 0);
		expect(newest.head).toBe(120);
		expect(newest.records.map((entry) => entry.seq)).toEqual(
			Array.from({ length: 50 }, (_, index) => 120 - index),
		);
		const oldest = await load(coordinator, 2);
		expect(oldest.back).toBe(2);
		expect(oldest.records.at(0)?.seq).toBe(20);
		expect(oldest.records.at(-1)?.seq).toBe(0);
	});

	it("asks for no records while the ledger is empty", async () => {
		head = -1;
		const fetchMock = serveLedger();
		await expect(createLedgerPages()(coordinator, 0)).resolves.toEqual({
			back: 0,
			head: -1,
			records: [],
		});
		expect(paths(fetchMock)).toEqual(["/v1/ledger/head"]);
	});

	it("returns the same page without its records while the head has not moved", async () => {
		head = 10;
		const fetchMock = serveLedger();
		const load = createLedgerPages();
		const first = await load(coordinator, 0);
		expect(await load(coordinator, 0)).toBe(first);
		expect(paths(fetchMock)).toEqual([
			"/v1/ledger/head",
			"/v1/ledger?after=-1&limit=11",
			"/v1/ledger/head",
		]);

		head = 11;
		const moved = await load(coordinator, 0);
		expect(moved.records.at(0)?.seq).toBe(11);
	});

	it("reads again for another page or another coordinator", async () => {
		head = 120;
		const fetchMock = serveLedger();
		const load = createLedgerPages();
		await load(coordinator, 0);
		await load(coordinator, 1);
		await load({ ...coordinator, baseUrl: "http://other.test" }, 1);
		expect(fetchMock).toHaveBeenCalledTimes(6);
	});
});
