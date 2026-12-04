// A minimal app for the shell's file handoff tests, written against the raw bridge like a tool
// without the SDK. It keeps one scratch file and shows what files.open returns.
const SAMPLE = { path: "samples/note.txt", text: "A note from Receiver" };

let port;
let nextId = 1;
const pending = new Map();

function connect() {
	const channel = new MessageChannel();
	port = channel.port1;
	return new Promise((resolve) => {
		port.onmessage = (event) => {
			const message = event.data;
			if (message.type === "ready") resolve(message);
			if (message.type === "response") pending.get(message.id)?.(message);
		};
		window.parent.postMessage({ protocol: "openware-bridge", version: 1, type: "connect" }, "*", [
			channel.port2,
		]);
	});
}

function call(method, params) {
	const id = nextId++;
	return new Promise((resolve) => {
		pending.set(id, resolve);
		port.postMessage({ type: "request", id, method, params });
	});
}

function show(text) {
	document.getElementById("result").textContent = text;
}

async function keepSample() {
	const data = new TextEncoder().encode(SAMPLE.text);
	const response = await call("storage.scratch.write", { path: SAMPLE.path, data });
	show(response.ok ? `Kept ${SAMPLE.path}` : `Failed: ${response.error.message}`);
}

function describe(file) {
	return `Opened ${file.name} (${file.type}): ${new TextDecoder().decode(file.data)}`;
}

async function open(params) {
	const response = await call("files.open", params);
	if (!response.ok) return show(`Failed: ${response.error.message}`);
	show(response.result.length === 0 ? "Opened nothing" : response.result.map(describe).join("\n"));
}

document.getElementById("keep").addEventListener("click", keepSample);
document.getElementById("open").addEventListener("click", () => open({}));
document
	.getElementById("open-pdf")
	.addEventListener("click", () => open({ accept: [".pdf", "application/pdf"] }));
connect();
