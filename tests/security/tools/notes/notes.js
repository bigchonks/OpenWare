// A minimal app for the assistant's tests, written against the raw bridge like a tool without the
// SDK. It holds one note, which its commands change, and answers the shell's calls.
const COMMANDS = {
	"text.type": "Types text at the end of the note",
	"text.delete": "Deletes the whole note",
	"file.print": "Prints the note",
};

const note = document.getElementById("note");

function run(command, args = {}) {
	if (command === "text.type") note.value += args.text;
	else if (command === "text.delete") note.value = "";
	else if (command !== "file.print") throw new Error(`${command} is not a command`);
	return "Done.";
}

const ANSWERS = {
	about: () => "Notes holds one note.",
	commands: () =>
		Object.entries(COMMANDS)
			.map(([id, does]) => `${id}  ${does}`)
			.join("\n"),
	describe: ({ commands }) => commands.map((id) => `${id}\n  ${COMMANDS[id]}`).join("\n\n"),
	run: ({ command, args }) => run(command, args),
	state: () => JSON.stringify({ text: note.value }),
	open: ({ files }) => {
		note.value = files.map((file) => new TextDecoder().decode(file.bytes)).join("\n");
		return "Done.";
	},
	save: () => ({ name: "note.txt", bytes: new TextEncoder().encode(note.value) }),
};

function answer({ id, call }) {
	try {
		return { type: "answer", id, ok: true, result: ANSWERS[call.op](call) };
	} catch (error) {
		return { type: "answer", id, ok: false, error: error.message };
	}
}

const channel = new MessageChannel();
channel.port1.onmessage = ({ data }) => {
	if (data.type === "call") channel.port1.postMessage(answer(data));
};
window.parent.postMessage(
	{ protocol: "openware-bridge", version: 1, type: "connect", calls: true },
	"*",
	[channel.port2],
);
