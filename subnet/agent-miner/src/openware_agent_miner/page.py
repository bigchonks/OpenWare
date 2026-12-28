"""The miner's page: one HTML file with its style and script, which reads the miner's JSON API
and updates in place. Colours, spacing and type are Openware's tokens, read from the clone's
packages/tool-sdk/styles/theme.json; its controls, tables and badges are styled as the dev sim's
pages are, from openware_shared.pagestyle. The script sets text with textContent only, never as HTML."""

import hashlib
import json
import re
from dataclasses import dataclass
from html import escape
from pathlib import Path

from openware_shared.pagestyle import BASE, TONES

THEME = "packages/tool-sdk/styles/theme.json"
AGENT_LINES = 400
TAIL_BYTES = 128 * 1024
ESCAPES = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)")


@dataclass(frozen=True, slots=True)
class Choice:
    id: str
    native: bool
    reason: str = ""
    """Why it cannot be chosen on this computer; empty when it can."""


def theme_css(repo: Path) -> str:
    """The light tokens on :root and the dark ones when the system prefers dark; nothing when the
    clone has no theme file, so the page falls back to the browser's own styles."""
    try:
        tokens = json.loads((repo / THEME).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ":root{color-scheme:light dark}"

    def block(mode: str) -> str:
        return "".join(
            f"--openware-{name}:{value};" for name, value in sorted(tokens[mode].items())
        )

    dark = f"@media (prefers-color-scheme:dark){{:root{{color-scheme:dark;{block('dark')}}}}}"
    return f":root{{color-scheme:light;{block('light')}}}{dark}"


def tail(path: Path, lines: int = AGENT_LINES) -> str:
    """The end of a log, without terminal colour codes."""
    try:
        with path.open("rb") as handle:
            size = handle.seek(0, 2)
            handle.seek(max(0, size - TAIL_BYTES))
            text = handle.read().decode("utf-8", errors="replace")
    except OSError:
        return ""
    rows = [ESCAPES.sub("", row).rsplit("\r", 1)[-1] for row in text.splitlines()]
    return "\n".join(rows[-lines:])


STYLE = (
    BASE
    + """
[hidden]{display:none!important}
:focus-visible{outline:2px solid var(--openware-focus);outline-offset:2px}
header{display:flex;flex-wrap:wrap;gap:var(--openware-space-3) var(--openware-space-4);align-items:center;padding:var(--openware-space-3) var(--openware-space-6);background:var(--openware-surface);border-bottom:1px solid var(--openware-border);position:sticky;top:0;z-index:var(--openware-z-header)}
header strong{font-size:var(--openware-font-size-lg)}
.header-status{display:flex;flex-wrap:wrap;gap:var(--openware-space-2) var(--openware-space-3);align-items:center;margin-left:auto}
.chip{display:inline-flex;align-items:center;gap:var(--openware-space-2);font-size:var(--openware-font-size-sm)}
.layout{display:grid;grid-template-columns:240px minmax(0,1fr);gap:var(--openware-space-6);max-width:1440px;margin:0 auto;padding:var(--openware-space-6)}
nav{position:sticky;top:calc(var(--header-height,52px) + var(--openware-space-6));align-self:start}
.nav-title{font-size:var(--openware-font-size-sm);color:var(--openware-text-muted);font-weight:var(--openware-font-weight-medium);margin:var(--openware-space-4) 0 var(--openware-space-2)}
.projects{list-style:none;margin:0;padding:0;display:grid;gap:var(--openware-space-1)}
.project-item{display:flex;align-items:flex-start;gap:var(--openware-space-2);padding:var(--openware-space-2);border-radius:var(--openware-radius)}
.project-item.current,.nav-overview.current{background:var(--openware-surface-sunken)}
.project-item input{margin-top:var(--openware-space-1);width:16px;height:16px;accent-color:var(--openware-accent-fill)}
.project-open,.nav-overview{all:unset;cursor:pointer;display:grid;gap:2px;min-width:0;flex:1;border-radius:var(--openware-radius)}
.nav-overview{display:block;padding:var(--openware-space-2);width:100%;box-sizing:border-box;font-weight:var(--openware-font-weight-medium)}
.project-open:focus-visible,.nav-overview:focus-visible{outline:2px solid var(--openware-focus);outline-offset:2px}
.project-name{font-weight:var(--openware-font-weight-medium);overflow-wrap:anywhere}
.project-line{font-size:var(--openware-font-size-xs);color:var(--openware-text-muted);overflow-wrap:anywhere}
main{min-width:0}
.stack{display:grid;gap:var(--openware-space-4)}
section,.card{background:var(--openware-surface);border:1px solid var(--openware-border);border-radius:var(--openware-radius-large);padding:var(--openware-space-4) var(--openware-space-5);min-width:0}
h1{font-size:var(--openware-font-size-xl);line-height:var(--openware-line-height-tight);margin:0}
h2{font-size:var(--openware-font-size-lg);margin:0 0 var(--openware-space-3)}
h3{font-size:var(--openware-font-size-md);margin:0 0 var(--openware-space-3)}
.head{display:flex;flex-wrap:wrap;gap:var(--openware-space-3);align-items:center}
.head .actions{margin-left:auto}
.actions{display:flex;flex-wrap:wrap;gap:var(--openware-space-2)}
pre{margin:0;background:var(--openware-surface-sunken);border:1px solid var(--openware-border);border-radius:var(--openware-radius);padding:var(--openware-space-3);max-height:520px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.badge{white-space:nowrap}
#offline{white-space:normal;overflow-wrap:anywhere;border-radius:var(--openware-radius)}
p{margin:0}
.hint{font-size:var(--openware-font-size-sm);color:var(--openware-text-muted)}
.above{margin-top:var(--openware-space-3)}
.below-2{margin-bottom:var(--openware-space-2)}
.below-3{margin-bottom:var(--openware-space-3)}
.below-4{margin-bottom:var(--openware-space-4)}
button{white-space:nowrap}
button.small{height:auto;padding:2px var(--openware-space-2);font-size:var(--openware-font-size-sm)}
.stepper{display:inline-flex;align-items:center;gap:var(--openware-space-1)}
.stepper button{width:28px;height:28px;padding:0}
.stepper output{min-width:1.5em;text-align:center;font-variant-numeric:tabular-nums;font-weight:var(--openware-font-weight-medium)}
.tabs{display:flex;flex-wrap:wrap;gap:var(--openware-space-1);border-bottom:1px solid var(--openware-border)}
.tab{background:none;color:var(--openware-text-muted);border:0;border-bottom:2px solid transparent;border-radius:0;height:auto;padding:var(--openware-space-2) var(--openware-space-3)}
.tab:hover:enabled{background:none;color:var(--openware-text)}
.tab[aria-selected="true"]{color:var(--openware-text);border-bottom-color:var(--openware-accent-fill)}
label.field{display:grid;gap:var(--openware-space-1);font-size:var(--openware-font-size-sm);color:var(--openware-text-muted)}
input,select{min-width:0}
.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--openware-space-3)}
fieldset{border:0;padding:0;margin:0}
legend{font-size:var(--openware-font-size-sm);color:var(--openware-text-muted);margin-bottom:var(--openware-space-1)}
.radio{display:flex;gap:var(--openware-space-2);align-items:center;padding:2px 0}
.radio input{accent-color:var(--openware-accent-fill);flex:none;width:16px;height:16px;margin:0}
.radio.option{width:fit-content;color:var(--openware-text);font-weight:var(--openware-font-weight-medium)}
.picker{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:var(--openware-space-4)}
.picked-list{list-style:none;margin:0 0 var(--openware-space-4);padding:0;display:grid;gap:var(--openware-space-2)}
.picked-item{border:1px solid var(--openware-border);border-radius:var(--openware-radius);padding:var(--openware-space-2) var(--openware-space-3);display:grid;gap:var(--openware-space-2)}
.picked-row{display:flex;gap:var(--openware-space-2);align-items:center;flex-wrap:wrap}
.picked-title{overflow-wrap:anywhere}
.filters{display:flex;flex-wrap:wrap;gap:var(--openware-space-2);margin-bottom:var(--openware-space-3)}
.filters input{flex:1;min-width:160px}
.task-rows{max-height:640px;overflow:auto;border:1px solid var(--openware-border);border-radius:var(--openware-radius)}
.task-rows>p{padding:var(--openware-space-3)}
.task-row{display:flex;gap:var(--openware-space-3);align-items:flex-start;padding:var(--openware-space-2) var(--openware-space-3);border-bottom:1px solid var(--openware-border);cursor:pointer}
.task-row:last-child{border-bottom:0}
.task-row input{margin-top:var(--openware-space-1);accent-color:var(--openware-accent-fill)}
.task-row .grow{flex:1;min-width:0}
.task-row .tags{display:flex;flex-wrap:wrap;gap:var(--openware-space-1);margin-top:2px}
.savebar{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:var(--openware-space-3);align-items:center;position:sticky;bottom:0;background:var(--openware-surface);padding:var(--openware-space-3) 0;border-top:1px solid var(--openware-border)}
details>summary{cursor:pointer;color:var(--openware-text-muted);font-size:var(--openware-font-size-sm)}
details[open]>summary{margin-bottom:var(--openware-space-2)}
#record{scroll-margin-top:calc(var(--header-height,52px) + var(--openware-space-4))}
#notice{position:fixed;right:var(--openware-space-4);bottom:var(--openware-space-4);max-width:min(480px,calc(100vw - 2*var(--openware-space-4)));z-index:var(--openware-z-toast)}
#notice p{background:var(--openware-surface);border:1px solid var(--openware-border);border-left:4px solid var(--openware-success);border-radius:var(--openware-radius);padding:var(--openware-space-3);box-shadow:var(--openware-shadow)}
#notice p.error{border-left-color:var(--openware-danger)}
.loading{padding:var(--openware-space-6)}
@media (max-width:900px){.layout{grid-template-columns:minmax(0,1fr);padding:var(--openware-space-4)}nav{position:static}.picker{grid-template-columns:minmax(0,1fr)}header{padding:var(--openware-space-3) var(--openware-space-4)}.header-status{margin-left:0}}
"""
)

SCRIPT = r"""
"use strict";
const meta = (name, from = document) => from.querySelector(`meta[name="${name}"]`)?.content ?? "";
let token = meta("miner-token");
const root = document.getElementById("app");
const ui = { state: null, view: "overview", tab: "output", tasks: {}, drafts: {}, filters: {}, record: null, check: null, offline: false, fault: "" };
const TABS = [["output", "Agent output"], ["tasks", "Tasks"], ["settings", "Settings"], ["history", "History"]];
// The status of a check or a submission has the tone the dev sim gives it; the other words are the miner's own.
const TONES = { ...JSON.parse(meta("status-tones") || "{}"), Done: "good", Running: "good", Failed: "bad", Cancelled: "warn", Stopped: "warn", Paused: "warn", "Time limit": "warn", "Out of time": "warn", Working: "info", "Wrapped up": "info", Skipped: "" };
const POLL_MS = 2000, ANSWER_MS = 10000, TASKS_AGAIN_MS = 30000;
const NOT_RUNNING = "The miner is not running";

// No answer came at all: the miner is stopped, or took too long. An answer that reports a fault is a plain Error.
class Unreachable extends Error {}

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (typeof value !== "string" && key in el) {
      el[key] = value;
      // Also as an attribute, which is what update() compares two builds of a control by.
      if (key === "checked" || key === "selected") el.setAttribute(key, "");
    } else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const badge = (text, tone) => h("span", { class: `badge ${tone ?? TONES[text] ?? ""}` }, text);
const clock = (iso) => (iso ? `${new Date(iso).toISOString().slice(11, 19)} UTC` : "");
const minutesTo = (iso) => Math.max(0, Math.floor((new Date(iso) - Date.now()) / 60000));
// Each project has rounds of its own, on its own clock.
const roundOpen = (p) => Boolean(p.round) && new Date(p.round.closes_at) > Date.now();
const roundText = (p) => !p.round ? "No round yet" : p.round.direct ? "Direct merges: every agent run goes to staging" : roundOpen(p) ? `Round ${p.round.number}, closes at ${clock(p.round.closes_at)}, in ${minutesTo(p.round.closes_at)} min` : `Round ${p.round.number}, closed at ${clock(p.round.closes_at)}${p.stage === "Working" ? "; the work goes on into its next round" : ""}`;
const took = (from, to) => {
  const s = Math.max(0, Math.round(((to ? new Date(to) : new Date()) - new Date(from)) / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min` : `${s} s`;
};
const value = (n) => Number(n || 0).toFixed(2);
const project = (id) => ui.state.projects.find((p) => p.id === id);
// The project whose view is open; none on the overview.
const viewed = () => (ui.view === "overview" ? undefined : project(ui.view));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const carriesOn = (problem) => `${problem}. This page carries on by itself when the miner answers again.`;

function selectedIn(node) {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed) return false;
  for (let i = 0; i < selection.rangeCount; i += 1) if (selection.getRangeAt(i).intersectsNode(node)) return true;
  return false;
}

// A restarted miner has a new token. While it serves this same page, the page takes the new token
// over, so what was chosen and not yet saved is not lost to a reload. A newer page has to be loaded.
async function retoken() {
  const response = await fetch("/", { cache: "no-store" });
  if (!response.ok) return false;
  const served = new DOMParser().parseFromString(await response.text(), "text/html");
  const fresh = meta("miner-token", served);
  if (!fresh || fresh === token || meta("miner-page", served) !== meta("miner-page")) return false;
  token = fresh;
  return true;
}

// `wait` is how long a read may take, in milliseconds; without it a request waits as long as the miner needs.
async function api(path, body, wait) {
  const call = () => fetch(path, body === undefined
    ? { cache: "no-store", signal: wait ? AbortSignal.timeout(wait) : undefined }
    : { method: "POST", headers: { "Content-Type": "application/json", "X-Miner-Token": token }, body: JSON.stringify(body) });
  let response;
  try {
    response = await call();
    if (body !== undefined && response.status === 403 && await retoken()) response = await call();
  } catch (error) {
    throw new Unreachable(error.name === "TimeoutError" ? "The miner did not answer in time" : NOT_RUNNING);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `The miner answered ${response.status}`);
  return data;
}

function notice(text, error) {
  const box = document.getElementById("notice");
  box.replaceChildren(text ? h("p", { class: error ? "error" : "" }, text) : "");
  clearTimeout(notice.timer);
  if (text) notice.timer = setTimeout(() => box.replaceChildren(), error ? 9000 : 3000);
}

// Sends a change and then shows the state as it is after it. Every region is drawn again either
// way, so a tick the miner did not take does not stay ticked.
async function send(path, body, done) {
  let problem = ui.offline ? carriesOn(ui.fault) : "";
  if (!problem) {
    try {
      await api(path, body);
    } catch (error) {
      problem = error instanceof Unreachable ? carriesOn(error.message) : error.message;
    }
  }
  if (problem) notice(problem, true);
  await poll(true);
  if (!problem && done) done();
  return !problem;
}

// Building a region again drops the focus when the focused control is in it. The focus goes back to
// the control with the same id or, when that one is gone or disabled, to the first usable one named
// in its data-focus-next.
function keepFocus(render) {
  const active = document.activeElement;
  const id = active && active.id;
  const next = id && active.dataset.focusNext ? active.dataset.focusNext.split(" ") : [];
  const start = active && "selectionStart" in active ? active.selectionStart : null;
  render();
  if (!id) return;
  const again = [id, ...next].map((other) => document.getElementById(other)).find((el) => el && !el.disabled);
  if (!again || again === document.activeElement) return;
  again.focus({ preventScroll: true });
  if (again.id === id && start !== null && "setSelectionRange" in again) try { again.setSelectionRange(start, start); } catch {}
}

function replace(id, node) {
  const old = document.getElementById(id);
  if (old) old.replaceWith(node);
}

// What a poll does with a region: `node` takes the place of the element with its id, and the answer
// is whether it did. An element that would come out the same stays, so a click on it is not lost and
// nothing in it moves, and so does one the person has selected text in. With `force` it is replaced
// all the same, as after a control is pressed. A handler may use only what its element shows, since
// an element that stays keeps the handlers it was built with.
function update(id, node, force) {
  const old = document.getElementById(id);
  if (!old || (!force && (old.isEqualNode(node) || selectedIn(old)))) return false;
  old.replaceWith(node);
  return true;
}

// The header's height, for what sticks or scrolls to just below it; it grows when its line wraps.
function measure() {
  const header = document.querySelector("header");
  if (header) document.documentElement.style.setProperty("--header-height", `${header.offsetHeight}px`);
}

function open(view) {
  ui.view = view;
  ui.record = null;
  ui.check = null;
  render();
  window.scrollTo(0, 0);
}

// Header and navigation

function headerStatus() {
  const s = ui.state, m = s.miner;
  return h("div", { id: "header-status", class: "header-status" },
    h("span", { class: "chip" }, "Projects at once",
      h("span", { class: "stepper" },
        h("button", { id: "parallel-down", "aria-label": "Work on one project fewer at once", disabled: m.parallel <= 1, onclick: () => send("/api/miner", { parallel: m.parallel - 1 }) }, "\u2212"),
        h("output", { "aria-label": "Projects at once" }, String(m.parallel)),
        h("button", { id: "parallel-up", "aria-label": "Work on one project more at once", disabled: m.parallel >= m.max_parallel, onclick: () => send("/api/miner", { parallel: m.parallel + 1 }) }, "+"))),
    ui.offline ? null : badge(m.paused ? "Paused" : "Running"),
    h("button", { id: "miner-pause", onclick: () => send("/api/miner", { paused: !m.paused }) }, m.paused ? "Resume the miner" : "Pause the miner"),
    h("span", { id: "offline", class: "badge bad", role: "status", hidden: !ui.fault }, ui.fault));
}

function stageLine(p) {
  const bits = [badge(p.stage)];
  if (p.task) bits.push(` ${p.task}`);
  if (p.pending) bits.push(" ", badge(`${{ cancel: "Cancel", wrapup: "Wrap up", stop: "Stop" }[p.pending]} asked`, "warn"));
  if (p.paused && p.stage !== "Paused") bits.push(" ", badge("Pauses after this task", "warn"));
  return bits;
}

function sidebar() {
  return h("nav", { id: "sidebar", "aria-label": "Miner" },
    h("button", { id: "nav-overview", class: `nav-overview${ui.view === "overview" ? " current" : ""}`, "aria-current": ui.view === "overview" ? "page" : null, onclick: () => open("overview") }, "Overview"),
    h("h2", { class: "nav-title" }, "Projects"),
    h("ul", { class: "projects" }, ui.state.projects.map((p) =>
      h("li", { class: `project-item${ui.view === p.id ? " current" : ""}` },
        h("input", { type: "checkbox", id: `select-${p.id}`, checked: p.selected, disabled: Boolean(p.blocked) && !p.selected, title: p.blocked || `Work on ${p.id} in each round`, "aria-label": `Work on ${p.id}`, onchange: (event) => send(`/api/projects/${p.id}`, { selected: event.target.checked }) }),
        h("button", { class: "project-open", id: `open-${p.id}`, "aria-current": ui.view === p.id ? "page" : null, onclick: () => open(p.id) },
          h("span", { class: "project-name" }, p.id, " ", badge(p.native ? "Desktop" : "Browser")),
          h("span", { class: "project-line" }, stageLine(p)),
          p.selected && p.round ? h("span", { class: "project-line muted" }, roundText(p)) : null,
          p.blocked ? h("span", { class: "project-line" }, p.blocked) : null)))));
}

// Overview

function overviewNow() {
  const s = ui.state;
  const working = s.projects.filter((p) => p.stage === "Working" || p.stage === "Paused");
  return h("section", { id: "overview-now", "aria-labelledby": "now-title" },
    h("h1", { id: "now-title" }, working.length > 1 ? `Working on ${working.length} projects` : working.length === 1 ? working[0].step || "Working" : s.step.text),
    working.length ? h("dl", {}, working.map((p) => [h("dt", {}, p.id), h("dd", {}, `${p.step}${p.since ? `, since ${clock(p.since)}` : ""}`)])) : h("p", { class: "muted" }, `Since ${clock(s.step.since)}`),
    s.problem ? h("p", { class: "hint" }, s.problem) : null);
}

function overviewProjects() {
  const rows = ui.state.projects.filter((p) => p.selected || p.stage !== "Waiting").map((p) =>
    h("tr", {},
      h("td", {}, h("button", { class: "small", id: `row-${p.id}`, onclick: () => open(p.id) }, p.id)),
      h("td", {}, p.round ? roundText(p) : h("span", { class: "muted" }, "Waiting for its first round")),
      h("td", {}, badge(p.stage)),
      h("td", {}, p.task ? `${p.task}: ${p.task_title}` : h("span", { class: "muted" }, p.step || (p.stage === "Done" || p.stage === "Skipped" ? "Waiting for its next round" : "Not started"))),
      h("td", {}, p.check ? [badge(p.check), ` ${value(p.check_value)} ${p.check_code || ""}`] : h("span", { class: "muted" }, "None yet")),
      h("td", {}, p.pushed ? [h("code", {}, p.pushed.slice(0, 9)), ` ${value(p.pushed_value)}`] : h("span", { class: "muted" }, "Nothing yet")),
      h("td", {}, p.note)));
  return h("section", { id: "overview-projects", "aria-labelledby": "round-title" },
    h("h2", { id: "round-title" }, "Projects"),
    h("p", { class: "hint below-2" }, "Each project has rounds of its own, so a project starts as soon as its round opens and a slot is free."),
    rows.length ? h("div", { class: "table" }, h("table", {}, h("thead", {}, h("tr", {}, ["Project", "Round", "Stage", "Doing", "Last check", "Pushed", "Note"].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, rows))) : h("p", { class: "muted" }, "Tick a project on the left to work on it."));
}

function overviewMessages() {
  const messages = ui.state.messages.map(([at, text]) => `${clock(at)}  ${text}`).join("\n");
  return h("section", { id: "overview-messages", "aria-labelledby": "messages-title" },
    h("h2", { id: "messages-title" }, "Messages"),
    messages ? h("pre", { id: "messages", tabindex: "0" }, messages) : h("p", { class: "muted" }, "No messages yet."));
}

function results(data) {
  if (typeof data === "string") return h("section", { id: "overview-results" }, h("h2", {}, "Your results"), h("p", { class: "muted" }, data));
  const subnet = data.network === "subnet";
  const headings = subnet ? ["Round", "Project", "Status", "Score", "Note"] : ["Round", "Project", "Status", "Value", "Rank", "Note"];
  const standing = subnet ? Object.entries(data.scores).map(([name, score]) => `${name} ${value(score)}`).join(", ") : "";
  const pushes = (data.pushes || []).map((push) => h("li", {}, `${push.project}: `, h("code", {}, String(push.commit || "").slice(0, 9)), ", checked and ranked when its round closes"));
  const rows = (data.submissions || []).slice(0, 10).map((row) =>
    h("tr", {}, h("td", { class: "number" }, row.round), h("td", {}, row.project), h("td", {}, badge(String(row.status))), h("td", { class: "number" }, value(row.value)), subnet ? null : h("td", { class: "number" }, row.rank || ""), h("td", {}, [row.merged ? "merged" : "", row.code || ""].filter(Boolean).join(", "))));
  return h("section", { id: "overview-results", "aria-labelledby": "results-title" },
    h("h2", { id: "results-title" }, "Your results"),
    subnet ? h("p", { id: "results-weight" }, `${(data.weight * 100).toFixed(2)}% of the miners' weight.${standing ? ` Score by project: ${standing}.` : ""}`) : null,
    pushes.length ? [h("p", {}, "Pushed in open rounds:"), h("ul", {}, pushes)] : null,
    rows.length ? h("div", { class: "table" }, h("table", {}, h("thead", {}, h("tr", {}, headings.map((t) => h("th", { scope: "col", class: ["Round", "Value", "Rank", "Score"].includes(t) ? "number" : "" }, t)))), h("tbody", {}, rows))) : h("p", { class: "muted" }, "No checked submissions yet."));
}

function modelField(id, current, placeholder, agent) {
  return [
    h("input", { type: "text", id, list: `${id}-models`, value: current ?? "", placeholder, disabled: !agent.models, autocomplete: "off" }),
    h("datalist", { id: `${id}-models` }, agent.suggestions.map((name) => h("option", { value: name }))),
  ];
}

function effortField(id, current, defaultLabel, agent, efforts) {
  return h("select", { id, disabled: !agent.effort },
    h("option", { value: "", selected: !current }, defaultLabel),
    efforts.map((level) => h("option", { value: level, selected: current === level }, level)));
}

function minerSettings() {
  const m = ui.state.miner, d = m.defaults, agent = m.agent;
  const read = () => ({
    model: document.getElementById("default-model").value.trim(),
    effort: document.getElementById("default-effort").value,
    time_limit_minutes: numberOrNull("default-time"),
    max_fix_rounds: numberOrNull("default-fixes", true),
  });
  return h("section", { id: "miner-settings", "aria-labelledby": "defaults-title" },
    h("h2", { id: "defaults-title" }, "Defaults for every project"),
    h("p", { class: "hint" }, `The agent: ${agent.kind}. A project or task can set its own.`, agent.models ? "" : " Models and effort levels cannot be passed to this agent.", agent.models && !agent.effort ? " This endpoint takes no effort level." : ""),
    h("div", { class: "fields above" },
      h("label", { class: "field" }, "Model", modelField("default-model", d.model, agent.kind === "Claude Code" ? "Claude Code's own choice" : "Model name", agent)),
      h("label", { class: "field" }, "Effort", effortField("default-effort", d.effort, agent.kind === "Claude Code" ? "Claude Code's own choice" : "The model's default", agent, m.efforts)),
      h("label", { class: "field" }, "Time per project in a round (minutes)", h("input", { type: "number", id: "default-time", min: "1", step: "1", value: d.time_limit_minutes ?? "", placeholder: "Until the round closes" })),
      h("label", { class: "field" }, "Fix attempts after a failed check", h("input", { type: "number", id: "default-fixes", min: "0", step: "1", value: d.max_fix_rounds ?? "" }))),
    h("div", { class: "actions above" },
      h("button", { id: "defaults-save", class: "primary", onclick: () => send("/api/miner", { defaults: read() }, () => notice("Defaults saved")) }, "Save defaults")));
}

function numberOrNull(id, whole) {
  const text = document.getElementById(id).value.trim();
  if (!text) return null;
  const n = whole ? Number.parseInt(text, 10) : Number.parseFloat(text);
  return Number.isNaN(n) ? text : n;
}

// A project

function projectHead(p) {
  // One id for the two states of a button that turns into its opposite, so the focus stays on it.
  const ids = { wrapup: "act-wrapup", cancel: "act-cancel", pause: "act-pause", resume: "act-pause", skip: "act-skip", unskip: "act-skip", stop: "act-stop" };
  const others = (id) => [...new Set(Object.values(ids)), `tab-${ui.tab}`].filter((other) => other !== id).join(" ");
  const act = (action, label, kind, ask) => h("button", { id: ids[action], class: kind, "data-focus-next": others(ids[action]), onclick: () => { if (!ask || confirm(ask)) send(`/api/projects/${p.id}/action`, { action }); } }, label);
  const buttons = [];
  // A task the agent chose itself has a title and no id.
  if ((p.task || p.task_title) && !p.pending) {
    buttons.push(act("wrapup", "Wrap up", "primary"), act("cancel", "Cancel task", "danger", `Cancel ${p.task || "the agent's task"}? Its unpushed changes are thrown away; work already pushed stays.`));
  }
  if (p.stage === "Working" || p.stage === "Paused") buttons.push(act("stop", "Stop project", "danger", `Stop ${p.id} for this round? Unpushed changes are thrown away; work already pushed stays.`));
  if (p.selected && p.stage !== "Done" && p.stage !== "Skipped") buttons.push(p.paused ? act("resume", "Resume project") : act("pause", "Pause project"));
  const between = p.stage === "Done" || ((p.stage === "Waiting" || p.stage === "Paused") && !p.step);
  if (p.selected && !p.skipped && between) buttons.push(act("skip", roundOpen(p) && p.stage !== "Done" ? "Skip this round" : "Skip its next round"));
  if (p.skipped) buttons.push(act("unskip", "Don't skip"));
  return h("section", { id: "project-head" },
    h("div", { class: "head" }, h("h1", {}, p.id), badge(p.native ? "Desktop" : "Browser"), stageLine(p), h("div", { class: "actions" }, buttons)),
    h("dl", { class: "above" },
      h("dt", {}, "Round"), h("dd", {}, p.round ? roundText(p) : h("span", { class: "muted" }, "Its first round has not opened yet")),
      h("dt", {}, "Doing"), h("dd", {}, p.step ? `${p.step}${p.since ? `, since ${clock(p.since)}` : ""}` : !p.selected ? "Not ticked, so not worked on" : p.stage === "Done" || p.stage === "Skipped" ? "Waiting for its next round" : "Waiting for its turn"),
      p.task || p.stage === "Working" ? [h("dt", {}, "Task"), h("dd", {}, p.task ? `${p.task}: ${p.task_title}` : p.task_title || "Preparing")] : null,
      p.model ? [h("dt", {}, "Model and effort"), h("dd", {}, `${p.model}, ${p.effort}`)] : null,
      h("dt", {}, "Last check"), h("dd", {}, p.check ? [badge(p.check), ` value ${value(p.check_value)} ${p.check_code || ""}`] : h("span", { class: "muted" }, "None yet")),
      h("dt", {}, "Pushed"), h("dd", {}, p.pushed ? [h("code", {}, p.pushed.slice(0, 9)), ` value ${value(p.pushed_value)}`] : h("span", { class: "muted" }, "Nothing yet this round")),
      p.note ? [h("dt", {}, "Note"), h("dd", {}, p.note)] : null,
      p.blocked ? [h("dt", {}, "On this computer"), h("dd", {}, p.blocked)] : null));
}

// The arrow keys, Home and End move along the tabs; only the open one is a Tab stop.
function tabKey(event, key) {
  const at = TABS.findIndex(([other]) => other === key);
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  ui.tab = TABS[(to + TABS.length) % TABS.length][0];
  render();
  document.getElementById(`tab-${ui.tab}`).focus();
}

function projectView(p) {
  return h("div", { class: "stack" },
    projectHead(p),
    h("div", { class: "tabs", role: "tablist", "aria-label": `${p.id} views` }, TABS.map(([key, label]) =>
      h("button", { role: "tab", id: `tab-${key}`, class: "tab", tabindex: ui.tab === key ? "0" : "-1", "aria-selected": String(ui.tab === key), "aria-controls": "tab-panel", onclick: () => { ui.tab = key; render(); }, onkeydown: (event) => tabKey(event, key) }, label))),
    h("div", { id: "tab-panel", role: "tabpanel", "aria-labelledby": `tab-${ui.tab}` }, panel(p)));
}

function panel(p) {
  if (ui.tab === "tasks") return tasksPanel(p);
  if (ui.tab === "settings") return settingsPanel(p);
  if (ui.tab === "history") return historyPanel(p);
  return h("section", {}, h("h2", { class: "head" }, "Agent output"), h("pre", { id: "output", tabindex: "0", "aria-label": `${p.id} agent output` }, "Loading…"));
}

function draftOf(p) {
  if (!ui.drafts[p.id]) ui.drafts[p.id] = structuredClone(p.settings);
  return ui.drafts[p.id];
}

function saveBar(p) {
  const dirty = ui.drafts[p.id] && !same(ui.drafts[p.id], p.settings);
  const after = `tab-${ui.tab}`;
  return h("div", { class: "savebar", id: "savebar" },
    h("button", { id: "settings-save", class: "primary", "data-focus-next": after, disabled: !dirty, onclick: () => send(`/api/projects/${p.id}`, { settings: ui.drafts[p.id] }, () => { delete ui.drafts[p.id]; notice(`${p.id}: saved`); render(); }) }, "Save"),
    h("button", { id: "settings-discard", "data-focus-next": after, disabled: !dirty, onclick: () => { delete ui.drafts[p.id]; render(); } }, "Discard changes"),
    h("span", { class: "hint" }, dirty ? "Unsaved changes. Saved changes apply from the next task." : "Changes apply from the next task the miner starts."));
}

function changed(p) {
  replace("savebar", saveBar(p));
}

// What a project's task list depends on besides its spec: a new round, a new base or a push changes
// which tasks are complete.
const tasksKey = (p) => JSON.stringify([p.round && p.round.base, p.round && p.round.number, p.pushed]);

// Asks for the project's tasks when the page has none, when they were listed for another round, base
// or push, and now and then while the list could not be fetched or its base's results are not known.
function wantTasks(p) {
  const kept = ui.tasks[p.id];
  if (kept && kept.loading) return;
  const settled = kept && !kept.error && kept.data?.known;
  if (!kept || kept.key !== tasksKey(p) || (!settled && Date.now() - kept.at >= TASKS_AGAIN_MS)) loadTasks(p.id);
}

async function loadTasks(id) {
  const p = project(id);
  if (!p || ui.tasks[id]?.loading) return;
  const kept = (ui.tasks[id] ??= {});
  kept.loading = true;
  const key = tasksKey(p);
  let data = null, error = "";
  try {
    data = await api(`/api/projects/${id}/tasks`);
  } catch (problem) {
    error = problem.message;
  }
  // A list that could not be fetched again stays as it was; the next try is a while later.
  const differs = data ? !same(data, kept.data) : !kept.data;
  Object.assign(kept, { loading: false, key, at: Date.now(), error }, data ? { data } : {});
  if (differs && ui.view === id && ui.tab === "tasks" && project(id)) redrawTasks(() => replace("tasks-panel", tasksPanel(project(id))));
}

// Draws part of the Tasks tab again without losing the person's place: what is being typed goes into
// the draft first, and the focus, the unfolded settings and the list's scroll position stay.
function redrawTasks(build) {
  const active = document.activeElement;
  if (active && active.matches("#picked input[type=text], #picked input[type=number]")) active.dispatchEvent(new Event("change"));
  const unfolded = [...document.querySelectorAll("#picked details[id]")].map((own) => [own.id, own.open]);
  const top = document.getElementById("task-rows")?.scrollTop ?? 0;
  keepFocus(build);
  for (const [id, open] of unfolded) {
    const own = document.getElementById(id);
    if (own) own.open = open;
  }
  const rows = document.getElementById("task-rows");
  if (rows) rows.scrollTop = top;
}

function status(task) {
  if (task.complete === true) return badge(task.pushed ? "Pushed" : "Complete", "good");
  if (task.waiting_on.length) return badge(`Waits on ${task.waiting_on.join(", ")}`, "warn");
  return task.complete === false ? badge("Open", "info") : badge("Not known yet");
}

function tasksPanel(p) {
  wantTasks(p);
  const kept = ui.tasks[p.id];
  if (!kept.data) {
    const again = () => { loadTasks(p.id); keepFocus(() => replace("tasks-panel", tasksPanel(p))); };
    return h("section", { id: "tasks-panel" }, kept.loading ? h("p", { class: "muted" }, "Loading the tasks…") : [
      h("p", { class: "muted below-3" }, kept.error),
      h("button", { id: "tasks-again", "data-focus-next": "tab-tasks", onclick: again }, "Try again")]);
  }
  const draft = draftOf(p);
  const byId = new Map(kept.data.tasks.map((t) => [t.id, t]));
  return h("section", { id: "tasks-panel" },
    h("div", { class: "picker" }, picked(p, draft, byId), catalogue(p, draft, kept.data)),
    saveBar(p));
}

function picked(p, draft, byId) {
  const move = (index, by) => { const list = draft.tasks; const [item] = list.splice(index, 1); list.splice(index + by, 0, item); rerenderPicked(p); };
  const remove = (id) => { draft.tasks = draft.tasks.filter((t) => t !== id); delete draft.task_settings[id]; rerenderPicked(p); const box = document.getElementById(`pick-${id}`); if (box) box.checked = false; };
  const items = draft.tasks.map((id, index) => {
    const task = byId.get(id);
    const own = draft.task_settings[id] || {};
    const set = (key, val) => { const next = { ...(draft.task_settings[id] || {}), [key]: val === "" ? null : val }; if (Object.values(next).every((v) => v === null || v === undefined)) delete draft.task_settings[id]; else draft.task_settings[id] = next; changed(p); };
    const agent = ui.state.miner.agent;
    // Where the focus goes when the button is disabled at an end of the list, or removed with its task.
    const afterRemove = [draft.tasks[index + 1], draft.tasks[index - 1]].filter(Boolean).map((other) => `remove-${other}`).concat("task-search").join(" ");
    return h("li", { class: "picked-item" },
      h("div", { class: "picked-title" }, h("span", { class: "muted" }, `${index + 1}. `), h("code", {}, id), task ? ` ${task.title}` : " (not in the spec)"),
      h("div", { class: "picked-row" },
        task ? status(task) : null,
        h("button", { class: "small", id: `up-${id}`, "data-focus-next": `down-${id} remove-${id}`, "aria-label": `Move ${id} up`, disabled: index === 0, onclick: () => move(index, -1) }, "↑"),
        h("button", { class: "small", id: `down-${id}`, "data-focus-next": `up-${id} remove-${id}`, "aria-label": `Move ${id} down`, disabled: index === draft.tasks.length - 1, onclick: () => move(index, 1) }, "↓"),
        h("button", { class: "small", id: `remove-${id}`, "data-focus-next": afterRemove, "aria-label": `Remove ${id}`, onclick: () => remove(id) }, "Remove")),
      h("details", { id: `own-${id}`, open: Object.keys(own).length > 0 },
        h("summary", {}, Object.keys(own).length ? "Own settings" : "Settings for this task"),
        h("div", { class: "fields" },
          h("label", { class: "field" }, "Model", modelField(`task-model-${id}`, own.model, "The project's", agent).map((el) => { el.addEventListener?.("change", (e) => set("model", e.target.value.trim())); return el; })),
          h("label", { class: "field" }, "Effort", (() => { const el = effortField(`task-effort-${id}`, own.effort, "The project's", agent, ui.state.miner.efforts); el.addEventListener("change", (e) => set("effort", e.target.value)); return el; })()),
          h("label", { class: "field" }, "Time limit (minutes)", h("input", { type: "number", id: `task-time-${id}`, min: "1", step: "1", value: own.time_limit_minutes ?? "", placeholder: "None", onchange: (e) => set("time_limit_minutes", e.target.value === "" ? "" : Number(e.target.value)) })),
          h("label", { class: "field" }, "Fix attempts", h("input", { type: "number", id: `task-fixes-${id}`, min: "0", step: "1", value: own.max_fix_rounds ?? "", placeholder: "The project's", onchange: (e) => set("max_fix_rounds", e.target.value === "" ? "" : Number.parseInt(e.target.value, 10)) })))));
  });
  return h("div", { id: "picked" },
    h("h2", {}, `Picked tasks (${draft.tasks.length})`),
    draft.tasks.length ? h("ol", { class: "picked-list" }, items) : h("p", { class: "hint below-4" }, "None picked, so the agent chooses the most valuable open task itself. Tick tasks on the right to choose them, in order."),
    h("fieldset", {},
      h("legend", {}, "When the picked tasks are done"),
      [["stop", "Stop this project for the round"], ["choose", "Let the agent choose more tasks"]].map(([key, label]) =>
        h("label", { class: "radio" }, h("input", { type: "radio", name: "after-tasks", id: `after-${key}`, value: key, checked: draft.after_tasks === key, onchange: () => { draft.after_tasks = key; changed(p); } }), label))));
}

function rerenderPicked(p) {
  const data = ui.tasks[p.id].data;
  redrawTasks(() => {
    replace("picked", picked(p, draftOf(p), new Map(data.tasks.map((t) => [t.id, t]))));
    changed(p);
  });
}

function catalogue(p, draft, data) {
  // Each project keeps its own filters: its priorities are its own.
  const f = (ui.filters[p.id] ??= { query: "", show: "open", priority: "all" });
  const priorities = [...new Set(data.tasks.map((t) => t.priority))].sort();
  const rows = () => {
    const query = f.query.toLowerCase();
    const shown = data.tasks.filter((t) => (f.show === "all" || (f.show === "open" ? t.complete !== true : t.complete === true)) && (f.priority === "all" || String(t.priority) === f.priority) && (!query || `${t.id} ${t.title}`.toLowerCase().includes(query)));
    return h("div", { id: "task-rows", class: "task-rows" }, shown.length ? shown.map((t) =>
      h("label", { class: "task-row" },
        h("input", { type: "checkbox", id: `pick-${t.id}`, checked: draft.tasks.includes(t.id), onchange: (e) => { if (e.target.checked) draft.tasks.push(t.id); else { draft.tasks = draft.tasks.filter((x) => x !== t.id); delete draft.task_settings[t.id]; } rerenderPicked(p); } }),
        h("span", { class: "grow" },
          h("span", {}, h("code", {}, t.id), ` ${t.title}`),
          h("span", { class: "tags" },
            badge(t.kind === "bug" ? `Bug, ${t.severity}` : `Priority ${t.priority}`),
            badge(`Worth ${value(t.worth)}`),
            t.kind === "feature" ? badge(`${t.met} of ${t.criteria} criteria met`) : null,
            status(t))))) : h("p", { class: "muted" }, "No task matches."));
  };
  const refilter = () => keepFocus(() => replace("task-rows", rows()));
  return h("div", {},
    h("h2", {}, `All tasks (${data.tasks.length})`),
    data.known ? null : h("p", { class: "hint below-2" }, "Which tasks are complete shows once its round's base results are known."),
    h("div", { class: "filters" },
      h("input", { type: "search", id: "task-search", placeholder: "Search by id or title", "aria-label": "Search tasks", value: f.query, oninput: (e) => { f.query = e.target.value; refilter(); } }),
      h("select", { id: "task-show", "aria-label": "Show", onchange: (e) => { f.show = e.target.value; refilter(); } }, [["open", "Open"], ["complete", "Complete"], ["all", "All"]].map(([k, l]) => h("option", { value: k, selected: f.show === k }, l))),
      h("select", { id: "task-priority", "aria-label": "Priority", onchange: (e) => { f.priority = e.target.value; refilter(); } }, h("option", { value: "all", selected: f.priority === "all" }, "Any priority"), priorities.map((n) => h("option", { value: String(n), selected: f.priority === String(n) }, `Priority ${n}`)))),
    rows());
}

function settingsPanel(p) {
  const draft = draftOf(p), m = ui.state.miner, agent = m.agent, d = m.defaults;
  const set = (key, val) => { draft[key] = val === "" ? null : val; changed(p); };
  const model = modelField("project-model", draft.model, d.model ? `The miner's: ${d.model}` : "The miner's", agent);
  model[0].addEventListener("change", (e) => set("model", e.target.value.trim()));
  const effort = effortField("project-effort", draft.effort, d.effort ? `The miner's: ${d.effort}` : "The miner's", agent, m.efforts);
  effort.addEventListener("change", (e) => set("effort", e.target.value));
  return h("section", { id: "settings-panel" },
    h("h2", {}, `${p.id} settings`),
    h("p", { class: "hint below-3" }, "Empty fields use the miner's defaults, set on the overview. A picked task can set its own on the Tasks tab."),
    h("div", { class: "fields below-3" },
      h("label", { class: "field" }, "Model", model),
      h("label", { class: "field" }, "Effort", effort),
      h("label", { class: "field" }, "Time in a round (minutes)", h("input", { type: "number", id: "project-time", min: "1", step: "1", value: draft.time_limit_minutes ?? "", placeholder: d.time_limit_minutes ? `The miner's: ${d.time_limit_minutes}` : "Until the round closes", onchange: (e) => set("time_limit_minutes", e.target.value === "" ? "" : Number(e.target.value)) })),
      h("label", { class: "field" }, "Fix attempts after a failed check", h("input", { type: "number", id: "project-fixes", min: "0", step: "1", value: draft.max_fix_rounds ?? "", placeholder: `The miner's: ${d.max_fix_rounds}`, onchange: (e) => set("max_fix_rounds", e.target.value === "" ? "" : Number.parseInt(e.target.value, 10)) }))),
    ui.state.miner.network === "subnet" ? null : h("label", { class: "radio option" }, h("input", { type: "checkbox", id: "project-direct", "aria-describedby": "project-direct-hint", checked: Boolean(draft.direct), onchange: (e) => { draft.direct = e.target.checked; changed(p); } }), "Direct merges"),
    ui.state.miner.network === "subnet" ? null : h("p", { class: "hint below-3", id: "project-direct-hint" }, "Every agent run goes straight to staging, with no round. The owner has to allow this miner first."),
    saveBar(p));
}

function historyTable(p) {
  const rows = [...p.tasks].reverse().map((r) =>
    h("tr", {},
      h("td", { class: "number" }, r.number),
      h("td", {}, r.task ? [h("code", {}, r.task), ` ${r.title}`] : r.title),
      h("td", {}, `${r.model}, ${r.effort}`),
      h("td", {}, clock(r.started)),
      h("td", {}, took(r.started, r.ended)),
      h("td", {}, badge(r.outcome), r.note ? h("div", { class: "hint" }, r.note) : null),
      h("td", { class: "number" }, r.value === null ? "" : value(r.value)),
      h("td", {}, h("button", { class: "small", id: `record-${r.number}`, "aria-label": `Details of task ${r.number}`, onclick: () => showRecord(p, r.number) }, "Details"))));
  return h("div", { id: "history" }, rows.length ? h("div", { class: "table" }, h("table", {}, h("thead", {}, h("tr", {}, ["#", "Task", "Model and effort", "Started", "Took", "Outcome", "Pushed value", ""].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, rows))) : h("p", { class: "muted" }, "No task has started in this round yet."));
}

async function showRecord(p, number) {
  try {
    ui.record = { number, ...(await api(`/api/projects/${p.id}/records/${number}`)) };
  } catch (error) {
    ui.record = { number, error: error.message };
  }
  replace("record", recordView());
  document.getElementById("record")?.scrollIntoView({ block: "start" });
}

function recordView() {
  const r = ui.record;
  if (!r) return h("div", { id: "record" });
  if (r.error) return h("section", { id: "record" }, h("h3", {}, `Task ${r.number}`), h("p", { class: "muted" }, r.error));
  return h("section", { id: "record", "aria-labelledby": "record-title" },
    h("h2", { id: "record-title" }, `Task ${r.number}`),
    h("div", { class: "stack" },
      h("div", {}, h("h3", {}, "Its last check"), r.report ? h("pre", {}, r.report) : h("p", { class: "muted" }, "No check ran.")),
      h("div", {}, h("h3", {}, "Changes since the base"), r.diff ? h("pre", {}, r.diff) : h("p", { class: "muted" }, "No changes.")),
      h("div", {}, h("h3", {}, `Prompts (${r.prompts.length})`), r.prompts.map((text, i) => h("details", {}, h("summary", {}, `Run ${i + 1}`), h("pre", {}, text))))));
}

async function showCheck(p) {
  try {
    ui.check = await api(`/api/projects/${p.id}/check`);
  } catch (error) {
    ui.check = { error: error.message };
  }
  replace("last-check", lastCheck(p));
}

function lastCheck(p) {
  const c = ui.check;
  return h("section", { id: "last-check", "aria-labelledby": "check-title" },
    h("div", { class: "head" }, h("h2", { id: "check-title" }, "The latest check"), h("div", { class: "actions" }, h("button", { id: "check-load", onclick: () => showCheck(p) }, c ? "Reload" : "Show it"))),
    !c ? h("p", { class: "hint" }, "Its summary and the end of each step's log.") : c.error ? h("p", { class: "muted" }, c.error) :
      h("div", { class: "stack" }, c.report ? h("pre", {}, c.report) : h("p", { class: "muted" }, "No check has run for this project yet."), c.logs.map((log) => h("details", {}, h("summary", {}, log.name), h("pre", {}, log.tail || "Empty")))));
}

function historyPanel(p) {
  return h("div", { class: "stack" }, h("section", {}, h("h2", {}, "Tasks in this round"), historyTable(p)), recordView(), lastCheck(p));
}

// Rendering and refreshing

function mainView() {
  const p = viewed();
  return p ? projectView(p) : h("div", { class: "stack" }, overviewNow(), overviewProjects(), overviewMessages(), results(ui.state.results), minerSettings());
}

function render() {
  if (!ui.state) return;
  keepFocus(() => root.replaceChildren(
    h("header", {}, h("strong", {}, "Agent miner"), h("span", { class: "muted" }, document.title.replace("Agent miner: ", "")), headerStatus()),
    h("div", { class: "layout" }, sidebar(), h("main", { id: "main" }, mainView()))));
  measure();
  refreshOutput();
}

// Draws again what changes while the miner runs, from the state the page holds.
function refresh(force) {
  keepFocus(() => {
    update("header-status", headerStatus(), force);
    update("sidebar", sidebar(), force);
    const p = viewed();
    if (p) {
      update("project-head", projectHead(p), force);
      if (ui.tab === "history") update("history", historyTable(p), force);
      return;
    }
    update("overview-now", overviewNow(), force);
    update("overview-projects", overviewProjects(), force);
    const pane = document.getElementById("messages");
    const top = pane ? pane.scrollTop : 0;
    const atEnd = !pane || top + pane.clientHeight >= pane.scrollHeight - 8;
    if (update("overview-messages", overviewMessages(), force)) {
      const again = document.getElementById("messages");
      if (again) again.scrollTop = atEnd ? again.scrollHeight : top;
    }
    update("overview-results", results(ui.state.results), force);
  });
  measure();
}

// The reply is for the project and tab that asked for it; one that comes after the person has gone
// elsewhere, or after a later request was made, is dropped.
async function refreshOutput(force) {
  const p = ui.state && viewed();
  if (!p || ui.tab !== "output" || !document.getElementById("output")) return;
  const turn = (refreshOutput.turn = (refreshOutput.turn || 0) + 1);
  let text;
  try {
    text = (await api(`/api/projects/${p.id}/output`, undefined, ANSWER_MS)).text || "The agent has not written anything yet.";
  } catch {
    return;
  }
  const pane = document.getElementById("output");
  if (!pane || turn !== refreshOutput.turn || ui.view !== p.id || ui.tab !== "output") return;
  if (pane.textContent === text || (!force && selectedIn(pane))) return;
  const atEnd = pane.textContent === "Loading…" || pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 8;
  pane.textContent = text;
  if (atEnd) pane.scrollTop = pane.scrollHeight;
}

async function pollOnce(force) {
  let state;
  try {
    state = await api("/api/state", undefined, ANSWER_MS);
  } catch (error) {
    ui.offline = error instanceof Unreachable;
    ui.fault = error.message;
    if (ui.state) refresh(force);
    else root.replaceChildren(h("p", { class: "loading" }, carriesOn(error.message)));
    return;
  }
  const first = !ui.state;
  ui.state = state;
  ui.offline = false;
  ui.fault = "";
  if (first) {
    render();
    return;
  }
  refresh(force);
  const p = viewed();
  if (p && ui.tab === "tasks") wantTasks(p);
  await refreshOutput(force);
}

// One request for the state at a time, and the next one POLL_MS after it ended. A forced poll starts
// after the one under way has ended, so it shows the state as it is after the change that asked for
// it, and it draws every region again.
let polling = null, queued = null, timer = null;

function poll(force) {
  if (!polling) {
    polling = pollOnce(force === true).finally(() => { polling = null; schedule(); });
    return polling;
  }
  if (force !== true) return polling;
  queued ??= polling.catch(() => {}).then(() => { queued = null; return poll(true); });
  return queued;
}

// A page nobody looks at asks the miner nothing; it polls at once when it is looked at again.
function schedule() {
  clearTimeout(timer);
  if (!document.hidden) timer = setTimeout(poll, POLL_MS);
}

document.addEventListener("visibilitychange", () => { if (document.hidden) clearTimeout(timer); else poll(); });
window.addEventListener("resize", measure);
poll();
"""

PAGE_VERSION = hashlib.sha256(SCRIPT.encode()).hexdigest()[:16]
"""Tells an open page whether a restarted miner still serves the script it runs."""


def page_html(*, title: str, repo: Path, token: str, nonce: str) -> str:
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<meta name="miner-token" content="{escape(token)}">'
        f'<meta name="miner-page" content="{PAGE_VERSION}">'
        f'<meta name="status-tones" content="{escape(json.dumps(TONES))}">'
        f"<title>Agent miner: {escape(title)}</title><style>{theme_css(repo)}{STYLE}</style>"
        '</head><body><div id="app"><p class="loading">Loading the miner\'s page…</p></div>'
        '<div id="notice" role="status" aria-live="polite"></div>'
        f'<script nonce="{escape(nonce)}">{SCRIPT}</script></body></html>'
    )
