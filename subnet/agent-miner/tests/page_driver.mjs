// Runs the miner's page in jsdom for test_agent_page.py, against the miner the test serves. Each
// line on standard input is a JSON command, answered with one JSON line:
//   {"open": url, "down": bool}  loads the page served at url, with the network up or down
//   {"run": code}                runs the body of an async function in the page; `test` is its bench
// The first argument is a package.json whose package depends on jsdom.
import { createRequire } from "node:module";
import { createInterface } from "node:readline";

const errors = [];
process.on("unhandledRejection", (error) => errors.push(String(error?.stack || error)));

let JSDOM, VirtualConsole;
try {
	({ JSDOM, VirtualConsole } = createRequire(process.argv[2])("jsdom"));
} catch (error) {
	console.log(JSON.stringify({ ready: false, error: String(error) }));
	process.exit(0);
}

let dom = null;

// What the test holds in its hands: the page's timers, which run only when the test fires them, and
// its network, which can be down, hold requests back, and time a read out.
function bench(window) {
	const timers = new Map();
	const test = { requests: [], asked: [], timeouts: [], down: false, active: 0, held: null };
	let next = 1;
	window.setTimeout = (callback, delay = 0) => {
		timers.set(next, { callback, delay });
		return next++;
	};
	window.clearTimeout = (id) => {
		timers.delete(id);
	};
	test.delays = () => [...timers.values()].map((timer) => timer.delay).sort((a, b) => a - b);
	test.fire = (delay) => {
		const due = [...timers].filter(([, timer]) => timer.delay === delay);
		for (const [id, timer] of due) {
			timers.delete(id);
			timer.callback();
		}
		return due.length;
	};
	test.hold = (part) => {
		test.held = { part, waiting: [] };
	};
	test.release = () => {
		const held = test.held;
		test.held = null;
		for (const go of held.waiting) go();
	};
	// Waits until the page has no request under way and has acted on the last answer.
	test.settle = async () => {
		for (let quiet = 0; quiet < 3; quiet = test.active ? 0 : quiet + 1)
			await new Promise((done) => setImmediate(done));
	};
	test.count = (request) => test.requests.filter((made) => made === request).length;
	window.AbortSignal.timeout = (after) => {
		const controller = new window.AbortController();
		test.timeouts.push({
			after,
			pass: () => controller.abort(new window.DOMException("timed out", "TimeoutError")),
		});
		return controller.signal;
	};
	window.fetch = async (path, options = {}) => {
		const { signal, ...rest } = options;
		test.requests.push(`${rest.method || "GET"} ${path}`);
		if (test.held && path.includes(test.held.part)) {
			await new Promise((go, stop) => {
				test.held.waiting.push(go);
				signal?.addEventListener("abort", () => stop(signal.reason));
			});
		}
		if (test.down) throw new TypeError("fetch failed");
		test.active += 1;
		try {
			const response = await fetch(new URL(path, window.location.href), rest);
			const text = await response.text();
			return {
				ok: response.ok,
				status: response.status,
				text: async () => text,
				json: async () => JSON.parse(text),
			};
		} finally {
			test.active -= 1;
		}
	};
	window.confirm = (question) => {
		test.asked.push(question);
		return true;
	};
	window.scrollTo = () => {};
	window.Element.prototype.scrollIntoView = () => {};
	window.structuredClone = structuredClone;
	window.test = test;
	return test;
}

async function open(url, down) {
	if (dom) dom.window.close();
	const html = await (await fetch(url)).text();
	const virtualConsole = new VirtualConsole();
	virtualConsole.on("jsdomError", (error) =>
		errors.push(String(error.detail?.stack || error.stack || error)),
	);
	dom = new JSDOM(html, {
		url,
		runScripts: "dangerously",
		pretendToBeVisual: true,
		virtualConsole,
		beforeParse(window) {
			bench(window).down = Boolean(down);
		},
	});
	await dom.window.eval("polling");
	return null;
}

const commands = {
	open: (command) => open(command.open, command.down),
	run: (command) => dom.window.eval(`(async () => {${command.run}\n})()`),
};

console.log(JSON.stringify({ ready: true }));
for await (const line of createInterface({ input: process.stdin })) {
	const command = JSON.parse(line);
	const reply = {};
	try {
		reply.value = (await commands["open" in command ? "open" : "run"](command)) ?? null;
	} catch (error) {
		reply.error = String(error?.stack || error);
	}
	reply.errors = errors.splice(0);
	console.log(JSON.stringify(reply));
}
if (dom) dom.window.close();
