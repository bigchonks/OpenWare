// Release console: reads and changes releases through the site Worker's admin API
// (services/platform/src/admin.ts). The token stays in this tab's session storage.

const TOKEN_KEY = "suite.console.token";
const ENVIRONMENTS = ["staging", "production"];

const byId = (id) => document.getElementById(id);
const status = byId("status");

function readToken() {
	try {
		return sessionStorage.getItem(TOKEN_KEY) ?? "";
	} catch {
		return "";
	}
}

function writeToken(token) {
	try {
		if (token === "") sessionStorage.removeItem(TOKEN_KEY);
		else sessionStorage.setItem(TOKEN_KEY, token);
	} catch {
		// The console still works for this page view.
	}
}

let token = readToken();

function say(message, isError = false) {
	status.textContent = message;
	status.classList.toggle("error", isError);
}

async function api(method, path, body) {
	const headers = { Authorization: `Bearer ${token}` };
	if (body !== undefined) headers["Content-Type"] = "application/json";
	const response = await fetch(`/admin${path}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const data = await response.json().catch(() => ({}));
	if (response.status === 401) throw new Error("The token was not accepted.");
	if (!response.ok) throw new Error(data.error ?? `The request failed (${response.status}).`);
	return data;
}

function element(tag, text, attributes = {}) {
	const node = document.createElement(tag);
	if (text !== undefined) node.textContent = text;
	for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
	return node;
}

function facts(entries) {
	const list = element("dl");
	for (const [term, value] of entries) {
		list.append(element("dt", term), element("dd", value));
	}
	return list;
}

function toolTable(tools) {
	const table = element("table");
	const head = element("tr");
	for (const title of ["Tool", "Build", "Built from"])
		head.append(element("th", title, { scope: "col" }));
	table.append(element("thead"), element("tbody"));
	table.tHead.append(head);
	for (const tool of tools) {
		const row = element("tr");
		row.append(
			element("td", tool.name),
			element("td", tool.build.slice(0, 12)),
			element("td", tool.commit.slice(0, 12)),
		);
		table.tBodies[0].append(row);
	}
	return table;
}

function rollbackForm(environment, history, currentId) {
	const earlier = history.filter((id) => id !== currentId);
	const form = element("form");
	if (earlier.length === 0) {
		form.append(element("p", "No earlier release to roll back to."));
		return form;
	}
	const label = element("label", undefined, { class: "field" });
	const select = element("select");
	for (const id of earlier) select.append(element("option", id, { value: id }));
	label.append(element("span", "Release to restore"), select);
	const button = element("button", `Roll back ${environment}`, { type: "submit" });
	form.append(label, button);
	form.addEventListener("submit", (event) => {
		event.preventDefault();
		if (!confirm(`Point ${environment} at release ${select.value}?`)) return;
		void act(`${environment} now serves ${select.value}.`, () =>
			api("POST", `/environments/${environment}/rollback`, { release: select.value }),
		);
	});
	return form;
}

function environmentCard(environment, entry) {
	const card = element("section", undefined, {
		class: "card",
		"aria-labelledby": `env-${environment}`,
	});
	const title = environment === "staging" ? "Staging" : "Production";
	card.append(element("h2", title, { id: `env-${environment}` }));
	const release = entry.current;
	if (release === null) {
		card.append(element("p", "No release yet."));
	} else {
		const rows = [
			["Release", release.id],
			["Published", new Date(release.created_at).toLocaleString()],
			["Commit", release.commit.slice(0, 12)],
		];
		if (release.from !== null) rows.push(["Promoted from", release.from]);
		card.append(facts(rows), toolTable(release.tools));
	}
	card.append(rollbackForm(environment, entry.history, release?.id));
	return card;
}

function render(state) {
	const container = byId("environments");
	container.replaceChildren(
		...ENVIRONMENTS.map((name) => environmentCard(name, state.environments[name])),
	);
	byId("last-promoted").textContent =
		`Last promoted staging release: ${state.last_promoted ?? "none"}`;
	byId("schedule-enabled").checked = state.schedule.enabled;
	byId("schedule-hours").value = state.schedule.hours_utc.join(", ");
	byId("disabled").textContent =
		state.disabled_tools.length === 0 ? "None." : state.disabled_tools.join(", ");
}

function showConsole(signedIn) {
	byId("sign-in").hidden = signedIn;
	byId("console").hidden = !signedIn;
}

async function load() {
	try {
		render(await api("GET", "/state"));
		showConsole(true);
		return true;
	} catch (error) {
		say(error.message, true);
		return false;
	}
}

async function act(done, run) {
	try {
		await run();
		await load();
		say(done);
	} catch (error) {
		say(error.message, true);
	}
}

function parseHours(text) {
	const hours = text
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean)
		.map(Number);
	const valid = hours.every((hour) => Number.isInteger(hour) && hour >= 0 && hour <= 23);
	return valid && new Set(hours).size === hours.length ? hours : null;
}

byId("sign-in").addEventListener("submit", async (event) => {
	event.preventDefault();
	token = byId("token").value.trim();
	if (await load()) {
		writeToken(token);
		byId("token").value = "";
		say("Signed in.");
	}
});

byId("sign-out").addEventListener("click", () => {
	token = "";
	writeToken("");
	showConsole(false);
	say("Signed out.");
});

byId("refresh").addEventListener("click", () => void act("Refreshed.", async () => undefined));

byId("promote").addEventListener("click", () => {
	if (!confirm("Copy the current staging release to production?")) return;
	void act("Promotion done.", async () => {
		const outcome = await api("POST", "/promote");
		if (!outcome.promoted) throw new Error("There is no staging release to promote.");
	});
});

byId("schedule").addEventListener("submit", (event) => {
	event.preventDefault();
	const hours = parseHours(byId("schedule-hours").value);
	if (hours === null) {
		say("Hours must be whole numbers from 0 to 23, separated by commas.", true);
		return;
	}
	const enabled = byId("schedule-enabled").checked;
	void act("Schedule saved.", () => api("PUT", "/schedule", { enabled, hours_utc: hours }));
});

if (token !== "") void load();
