"""The miner's page: one HTML file with its style and script, which reads the miner's JSON API
and updates in place. Colours, spacing and type are the suite's tokens, read from the clone's
packages/tool-sdk/styles/theme.json. The script sets text with textContent only, never as HTML."""

import json
import re
from dataclasses import dataclass
from html import escape
from pathlib import Path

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
        return "".join(f"--suite-{name}:{value};" for name, value in sorted(tokens[mode].items()))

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


STYLE = """
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--suite-bg);color:var(--suite-text);font:var(--suite-font-size-md)/var(--suite-line-height) var(--suite-font-sans)}
:focus-visible{outline:2px solid var(--suite-focus);outline-offset:2px}
header{display:flex;flex-wrap:wrap;gap:var(--suite-space-3) var(--suite-space-4);align-items:center;padding:var(--suite-space-3) var(--suite-space-6);background:var(--suite-surface);border-bottom:1px solid var(--suite-border);position:sticky;top:0;z-index:2}
header strong{font-size:var(--suite-font-size-lg)}
.header-status{display:flex;flex-wrap:wrap;gap:var(--suite-space-2) var(--suite-space-3);align-items:center;margin-left:auto}
.chip{display:inline-flex;align-items:center;gap:var(--suite-space-2);font-size:var(--suite-font-size-sm)}
.layout{display:grid;grid-template-columns:240px minmax(0,1fr);gap:var(--suite-space-6);max-width:1440px;margin:0 auto;padding:var(--suite-space-6)}
nav{position:sticky;top:76px;align-self:start}
.nav-title{font-size:var(--suite-font-size-sm);color:var(--suite-text-muted);font-weight:var(--suite-font-weight-medium);margin:var(--suite-space-4) 0 var(--suite-space-2)}
.projects{list-style:none;margin:0;padding:0;display:grid;gap:var(--suite-space-1)}
.project-item{display:flex;align-items:flex-start;gap:var(--suite-space-2);padding:var(--suite-space-2);border-radius:var(--suite-radius)}
.project-item.current,.nav-overview.current{background:var(--suite-surface-sunken)}
.project-item input{margin-top:4px;width:16px;height:16px;accent-color:var(--suite-accent-fill)}
.project-open,.nav-overview{all:unset;cursor:pointer;display:grid;gap:2px;min-width:0;flex:1;border-radius:var(--suite-radius)}
.nav-overview{display:block;padding:var(--suite-space-2);width:100%;box-sizing:border-box;font-weight:var(--suite-font-weight-medium)}
.project-open:focus-visible,.nav-overview:focus-visible{outline:2px solid var(--suite-focus);outline-offset:2px}
.project-name{font-weight:var(--suite-font-weight-medium);overflow-wrap:anywhere}
.project-line{font-size:var(--suite-font-size-xs);color:var(--suite-text-muted);overflow-wrap:anywhere}
main{min-width:0}
.stack{display:grid;gap:var(--suite-space-4)}
section,.card{background:var(--suite-surface);border:1px solid var(--suite-border);border-radius:var(--suite-radius-large);padding:var(--suite-space-4) var(--suite-space-5);min-width:0}
h1{font-size:var(--suite-font-size-xl);line-height:var(--suite-line-height-tight);margin:0}
h2{font-size:var(--suite-font-size-lg);margin:0 0 var(--suite-space-3)}
h3{font-size:var(--suite-font-size-md);margin:0 0 var(--suite-space-3)}
.head{display:flex;flex-wrap:wrap;gap:var(--suite-space-3);align-items:center}
.head .actions{margin-left:auto}
.actions{display:flex;flex-wrap:wrap;gap:var(--suite-space-2)}
dl{display:grid;grid-template-columns:max-content 1fr;gap:var(--suite-space-1) var(--suite-space-4);margin:0}
dt{color:var(--suite-text-muted)}dd{margin:0;min-width:0;overflow-wrap:anywhere}
.table{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:var(--suite-font-size-sm)}
th,td{text-align:left;padding:var(--suite-space-2) var(--suite-space-3);border-bottom:1px solid var(--suite-border);vertical-align:top}
th{color:var(--suite-text-muted);font-weight:var(--suite-font-weight-medium)}
.number{text-align:right;font-variant-numeric:tabular-nums}
code,pre{font-family:var(--suite-font-mono);font-size:var(--suite-font-size-sm)}
pre{margin:0;background:var(--suite-surface-sunken);border:1px solid var(--suite-border);border-radius:var(--suite-radius);padding:var(--suite-space-3);max-height:520px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.badge{display:inline-block;padding:0 var(--suite-space-2);border-radius:var(--suite-radius-full);font-size:var(--suite-font-size-xs);font-weight:var(--suite-font-weight-medium);background:var(--suite-surface-sunken);color:var(--suite-text-muted);border:1px solid var(--suite-border);white-space:nowrap}
.good{background:var(--suite-success-subtle);color:var(--suite-success);border-color:transparent}
.bad{background:var(--suite-danger-subtle);color:var(--suite-danger);border-color:transparent}
.warn{background:var(--suite-warning-subtle);color:var(--suite-warning);border-color:transparent}
.info{background:var(--suite-info-subtle);color:var(--suite-info);border-color:transparent}
.muted{color:var(--suite-text-muted)}
p{margin:0}
.hint{font-size:var(--suite-font-size-sm);color:var(--suite-text-muted)}
button{height:var(--suite-control-height);padding:0 var(--suite-space-4);border:1px solid transparent;border-radius:var(--suite-radius);background:var(--suite-accent-fill);color:var(--suite-accent-fill-text);font:inherit;font-weight:var(--suite-font-weight-medium);cursor:pointer;white-space:nowrap}
button:hover{background:var(--suite-accent-fill-hover)}
button.secondary{background:var(--suite-surface);color:var(--suite-text);border-color:var(--suite-border-strong)}
button.secondary:hover{background:var(--suite-surface-sunken)}
button.danger{background:var(--suite-surface);color:var(--suite-danger);border-color:var(--suite-danger)}
button.danger:hover{background:var(--suite-danger-subtle)}
button.small{height:auto;padding:2px var(--suite-space-2);font-size:var(--suite-font-size-sm)}
button:disabled{opacity:.5;cursor:not-allowed}
.stepper{display:inline-flex;align-items:center;gap:var(--suite-space-1)}
.stepper button{width:28px;height:28px;padding:0}
.stepper output{min-width:1.5em;text-align:center;font-variant-numeric:tabular-nums;font-weight:var(--suite-font-weight-medium)}
.tabs{display:flex;flex-wrap:wrap;gap:var(--suite-space-1);border-bottom:1px solid var(--suite-border)}
.tab{background:none;color:var(--suite-text-muted);border:0;border-bottom:2px solid transparent;border-radius:0;height:auto;padding:var(--suite-space-2) var(--suite-space-3)}
.tab:hover{background:none;color:var(--suite-text)}
.tab[aria-selected="true"]{color:var(--suite-text);border-bottom-color:var(--suite-accent-fill)}
label.field{display:grid;gap:var(--suite-space-1);font-size:var(--suite-font-size-sm);color:var(--suite-text-muted)}
input[type=text],input[type=number],input[type=search],select{height:var(--suite-control-height);padding:0 var(--suite-space-2);border:1px solid var(--suite-border-strong);border-radius:var(--suite-radius);background:var(--suite-surface);color:var(--suite-text);font:inherit;min-width:0}
.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--suite-space-3)}
fieldset{border:0;padding:0;margin:0}
legend{font-size:var(--suite-font-size-sm);color:var(--suite-text-muted);margin-bottom:var(--suite-space-1)}
.radio{display:flex;gap:var(--suite-space-2);align-items:center;padding:2px 0}
.radio input{accent-color:var(--suite-accent-fill)}
.picker{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:var(--suite-space-4)}
.picked-list{list-style:none;margin:0 0 var(--suite-space-4);padding:0;display:grid;gap:var(--suite-space-2)}
.picked-item{border:1px solid var(--suite-border);border-radius:var(--suite-radius);padding:var(--suite-space-2) var(--suite-space-3);display:grid;gap:var(--suite-space-2)}
.picked-row{display:flex;gap:var(--suite-space-2);align-items:center;flex-wrap:wrap}
.picked-title{overflow-wrap:anywhere}
.filters{display:flex;flex-wrap:wrap;gap:var(--suite-space-2);margin-bottom:var(--suite-space-3)}
.filters input{flex:1;min-width:160px}
.task-rows{max-height:640px;overflow:auto;border:1px solid var(--suite-border);border-radius:var(--suite-radius)}
.task-row{display:flex;gap:var(--suite-space-3);align-items:flex-start;padding:var(--suite-space-2) var(--suite-space-3);border-bottom:1px solid var(--suite-border);cursor:pointer}
.task-row:last-child{border-bottom:0}
.task-row input{margin-top:4px;accent-color:var(--suite-accent-fill)}
.task-row .grow{flex:1;min-width:0}
.task-row .tags{display:flex;flex-wrap:wrap;gap:var(--suite-space-1);margin-top:2px}
.savebar{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:var(--suite-space-3);align-items:center;position:sticky;bottom:0;background:var(--suite-surface);padding:var(--suite-space-3) 0;border-top:1px solid var(--suite-border)}
details>summary{cursor:pointer;color:var(--suite-text-muted);font-size:var(--suite-font-size-sm)}
details[open]>summary{margin-bottom:var(--suite-space-2)}
#notice{position:fixed;right:var(--suite-space-4);bottom:var(--suite-space-4);max-width:min(480px,calc(100vw - 32px));z-index:3}
#notice p{background:var(--suite-surface);border:1px solid var(--suite-border);border-left:4px solid var(--suite-success);border-radius:var(--suite-radius);padding:var(--suite-space-3);box-shadow:0 4px 16px rgba(0,0,0,.15)}
#notice p.error{border-left-color:var(--suite-danger)}
.loading{padding:var(--suite-space-6)}
@media (max-width:900px){.layout{grid-template-columns:minmax(0,1fr);padding:var(--suite-space-4)}nav{position:static}.picker{grid-template-columns:minmax(0,1fr)}header{padding:var(--suite-space-3) var(--suite-space-4)}.header-status{margin-left:0}}
"""

SCRIPT = r"""
"use strict";
const token = document.querySelector('meta[name="miner-token"]').content;
const root = document.getElementById("app");
const ui = { state: null, view: "overview", tab: "output", tasks: {}, drafts: {}, filters: { query: "", show: "open", priority: "all" }, record: null, check: null, offline: false };
const TABS = [["output", "Agent output"], ["tasks", "Tasks"], ["settings", "Settings"], ["history", "History"]];
const TONES = { passed: "good", Done: "good", Running: "good", failed: "bad", Failed: "bad", error: "warn", Cancelled: "warn", Stopped: "warn", Paused: "warn", "Time limit": "warn", "Out of time": "warn", Working: "info", "Wrapped up": "info", Skipped: "" };

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (typeof value !== "string" && key in el) el[key] = value;
    else el.setAttribute(key, value === true ? "" : String(value));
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
const roundText = (p) => !p.round ? "No round yet" : roundOpen(p) ? `Round ${p.round.number}, closes at ${clock(p.round.closes_at)}, in ${minutesTo(p.round.closes_at)} min` : `Round ${p.round.number}, closed at ${clock(p.round.closes_at)}${p.stage === "Working" ? "; the work goes on into its next round" : ""}`;
const took = (from, to) => {
  const s = Math.max(0, Math.round(((to ? new Date(to) : new Date()) - new Date(from)) / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min` : `${s} s`;
};
const value = (n) => Number(n || 0).toFixed(2);
const project = (id) => ui.state.projects.find((p) => p.id === id);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function api(path, body) {
  const options = body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json", "X-Miner-Token": token }, body: JSON.stringify(body) };
  const response = await fetch(path, options);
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

async function send(path, body, done) {
  try {
    await api(path, body);
    await poll();
    if (done) done();
    return true;
  } catch (error) {
    notice(error.message, true);
    return false;
  }
}

function keepFocus(render) {
  const active = document.activeElement;
  const id = active && active.id;
  const start = active && "selectionStart" in active ? active.selectionStart : null;
  render();
  if (!id) return;
  const again = document.getElementById(id);
  if (again && again !== active) {
    again.focus();
    if (start !== null && "setSelectionRange" in again) try { again.setSelectionRange(start, start); } catch {}
  }
}

function replace(id, node) {
  const old = document.getElementById(id);
  if (old) old.replaceWith(node);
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
        h("button", { id: "parallel-down", class: "secondary", "aria-label": "Work on one project fewer at once", disabled: m.parallel <= 1, onclick: () => send("/api/miner", { parallel: m.parallel - 1 }) }, "\u2212"),
        h("output", { "aria-label": "Projects at once" }, String(m.parallel)),
        h("button", { id: "parallel-up", class: "secondary", "aria-label": "Work on one project more at once", disabled: m.parallel >= m.max_parallel, onclick: () => send("/api/miner", { parallel: m.parallel + 1 }) }, "+"))),
    badge(m.paused ? "Paused" : "Running"),
    h("button", { id: "miner-pause", class: "secondary", onclick: () => send("/api/miner", { paused: !m.paused }) }, m.paused ? "Resume the miner" : "Pause the miner"),
    h("span", { id: "offline", class: "badge bad", role: "status", hidden: !ui.offline }, "The miner is not running"));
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

function overviewLive() {
  const s = ui.state;
  const working = s.projects.filter((p) => p.stage === "Working" || p.stage === "Paused");
  const rows = s.projects.filter((p) => p.selected || p.stage !== "Waiting").map((p) =>
    h("tr", {},
      h("td", {}, h("button", { class: "small secondary", id: `row-${p.id}`, onclick: () => open(p.id) }, p.id)),
      h("td", {}, p.round ? roundText(p) : h("span", { class: "muted" }, "Waiting for its first round")),
      h("td", {}, badge(p.stage)),
      h("td", {}, p.task ? `${p.task}: ${p.task_title}` : h("span", { class: "muted" }, p.step || (p.stage === "Done" || p.stage === "Skipped" ? "Waiting for its next round" : "Not started"))),
      h("td", {}, p.check ? [badge(p.check), ` ${value(p.check_value)} ${p.check_code || ""}`] : h("span", { class: "muted" }, "None yet")),
      h("td", {}, p.pushed ? [h("code", {}, p.pushed.slice(0, 9)), ` ${value(p.pushed_value)}`] : h("span", { class: "muted" }, "Nothing yet")),
      h("td", {}, p.note)));
  const messages = s.messages.map(([at, text]) => `${clock(at)}  ${text}`).join("\n");
  return h("div", { id: "overview-live", class: "stack" },
    h("section", { "aria-labelledby": "now-title" },
      h("h1", { id: "now-title" }, working.length > 1 ? `Working on ${working.length} projects` : working.length === 1 ? working[0].step || "Working" : s.step.text),
      working.length ? h("dl", {}, working.map((p) => [h("dt", {}, p.id), h("dd", {}, `${p.step}${p.since ? `, since ${clock(p.since)}` : ""}`)])) : h("p", { class: "muted" }, `Since ${clock(s.step.since)}`),
      s.problem ? h("p", { class: "hint" }, s.problem) : null),
    h("section", { "aria-labelledby": "round-title" },
      h("h2", { id: "round-title" }, "Projects"),
      h("p", { class: "hint", style: "margin-bottom:8px" }, "Each project has rounds of its own, so a project starts as soon as its round opens and a slot is free."),
      rows.length ? h("div", { class: "table" }, h("table", {}, h("thead", {}, h("tr", {}, ["Project", "Round", "Stage", "Doing", "Last check", "Pushed", "Note"].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, rows))) : h("p", { class: "muted" }, "Tick a project on the left to work on it.")),
    h("section", { "aria-labelledby": "messages-title" },
      h("h2", { id: "messages-title" }, "Messages"),
      messages ? h("pre", { id: "messages", tabindex: "0" }, messages) : h("p", { class: "muted" }, "No messages yet.")),
    results(s.results));
}

function results(data) {
  if (typeof data === "string") return h("section", {}, h("h2", {}, "Your results"), h("p", { class: "muted" }, data));
  const pushes = (data.pushes || []).map((push) => h("li", {}, `${push.project}: `, h("code", {}, String(push.commit || "").slice(0, 9)), ", checked and ranked when its round closes"));
  const rows = (data.submissions || []).slice(0, 10).map((row) =>
    h("tr", {}, h("td", { class: "number" }, row.round), h("td", {}, row.project), h("td", {}, badge(String(row.status))), h("td", { class: "number" }, value(row.value)), h("td", { class: "number" }, row.rank || ""), h("td", {}, [row.merged ? "merged" : "", row.code || ""].filter(Boolean).join(", "))));
  return h("section", { "aria-labelledby": "results-title" },
    h("h2", { id: "results-title" }, "Your results"),
    pushes.length ? [h("p", {}, "Pushed in open rounds:"), h("ul", {}, pushes)] : null,
    rows.length ? h("div", { class: "table" }, h("table", {}, h("thead", {}, h("tr", {}, ["Round", "Project", "Status", "Value", "Rank", "Note"].map((t) => h("th", { scope: "col", class: ["Round", "Value", "Rank"].includes(t) ? "number" : "" }, t)))), h("tbody", {}, rows))) : h("p", { class: "muted" }, "No checked submissions yet."));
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
    h("div", { class: "fields", style: "margin-top:12px" },
      h("label", { class: "field" }, "Model", modelField("default-model", d.model, agent.kind === "Claude Code" ? "Claude Code's own choice" : "Model name", agent)),
      h("label", { class: "field" }, "Effort", effortField("default-effort", d.effort, agent.kind === "Claude Code" ? "Claude Code's own choice" : "The model's default", agent, m.efforts)),
      h("label", { class: "field" }, "Time per project in a round (minutes)", h("input", { type: "number", id: "default-time", min: "1", step: "1", value: d.time_limit_minutes ?? "", placeholder: "Until the round closes" })),
      h("label", { class: "field" }, "Fix attempts after a failed check", h("input", { type: "number", id: "default-fixes", min: "0", step: "1", value: d.max_fix_rounds ?? "" }))),
    h("div", { class: "actions", style: "margin-top:12px" },
      h("button", { id: "defaults-save", onclick: () => send("/api/miner", { defaults: read() }, () => notice("Defaults saved")) }, "Save defaults")));
}

function numberOrNull(id, whole) {
  const text = document.getElementById(id).value.trim();
  if (!text) return null;
  const n = whole ? Number.parseInt(text, 10) : Number.parseFloat(text);
  return Number.isNaN(n) ? text : n;
}

// A project

function projectHead(p) {
  const act = (action, label, kind, ask) => h("button", { id: `act-${action}`, class: kind, onclick: () => { if (!ask || confirm(ask)) send(`/api/projects/${p.id}/action`, { action }); } }, label);
  const buttons = [];
  if (p.task && !p.pending) {
    buttons.push(act("wrapup", "Wrap up", "", null), act("cancel", "Cancel task", "danger", `Cancel ${p.task || "the agent's task"}? Its unpushed changes are thrown away; work already pushed stays.`));
  }
  if (p.stage === "Working" || p.stage === "Paused") buttons.push(act("stop", "Stop project", "danger", `Stop ${p.id} for this round? Unpushed changes are thrown away; work already pushed stays.`));
  if (p.selected && p.stage !== "Done" && p.stage !== "Skipped") buttons.push(p.paused ? act("resume", "Resume project", "secondary") : act("pause", "Pause project", "secondary"));
  const between = p.stage === "Done" || ((p.stage === "Waiting" || p.stage === "Paused") && !p.step);
  if (p.selected && !p.skipped && between) buttons.push(act("skip", roundOpen(p) && p.stage !== "Done" ? "Skip this round" : "Skip its next round", "secondary"));
  if (p.skipped) buttons.push(act("unskip", "Don't skip", "secondary"));
  return h("section", { id: "project-head" },
    h("div", { class: "head" }, h("h1", {}, p.id), badge(p.native ? "Desktop" : "Browser"), stageLine(p), h("div", { class: "actions" }, buttons)),
    h("dl", { style: "margin-top:12px" },
      h("dt", {}, "Round"), h("dd", {}, p.round ? roundText(p) : h("span", { class: "muted" }, "Its first round has not opened yet")),
      h("dt", {}, "Doing"), h("dd", {}, p.step ? `${p.step}${p.since ? `, since ${clock(p.since)}` : ""}` : !p.selected ? "Not ticked, so not worked on" : p.stage === "Done" || p.stage === "Skipped" ? "Waiting for its next round" : "Waiting for its turn"),
      p.task || p.stage === "Working" ? [h("dt", {}, "Task"), h("dd", {}, p.task ? `${p.task}: ${p.task_title}` : p.task_title || "Preparing")] : null,
      p.model ? [h("dt", {}, "Model and effort"), h("dd", {}, `${p.model}, ${p.effort}`)] : null,
      h("dt", {}, "Last check"), h("dd", {}, p.check ? [badge(p.check), ` value ${value(p.check_value)} ${p.check_code || ""}`] : h("span", { class: "muted" }, "None yet")),
      h("dt", {}, "Pushed"), h("dd", {}, p.pushed ? [h("code", {}, p.pushed.slice(0, 9)), ` value ${value(p.pushed_value)}`] : h("span", { class: "muted" }, "Nothing yet this round")),
      p.note ? [h("dt", {}, "Note"), h("dd", {}, p.note)] : null,
      p.blocked ? [h("dt", {}, "On this computer"), h("dd", {}, p.blocked)] : null));
}

function projectView(p) {
  return h("div", { class: "stack" },
    projectHead(p),
    h("div", { class: "tabs", role: "tablist", "aria-label": `${p.id} views` }, TABS.map(([key, label]) =>
      h("button", { role: "tab", id: `tab-${key}`, class: "tab", "aria-selected": String(ui.tab === key), "aria-controls": "tab-panel", onclick: () => { ui.tab = key; render(); } }, label))),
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
  return h("div", { class: "savebar", id: "savebar" },
    h("button", { id: "settings-save", disabled: !dirty, onclick: () => send(`/api/projects/${p.id}`, { settings: ui.drafts[p.id] }, () => { delete ui.drafts[p.id]; notice(`${p.id}: saved`); render(); }) }, "Save"),
    h("button", { id: "settings-discard", class: "secondary", disabled: !dirty, onclick: () => { delete ui.drafts[p.id]; render(); } }, "Discard changes"),
    h("span", { class: "hint" }, dirty ? "Unsaved changes. Saved changes apply from the next task." : "Changes apply from the next task the miner starts."));
}

function changed(p) {
  replace("savebar", saveBar(p));
}

async function loadTasks(id) {
  try {
    ui.tasks[id] = await api(`/api/projects/${id}/tasks`);
  } catch (error) {
    ui.tasks[id] = { error: error.message };
  }
  if (ui.view === id && ui.tab === "tasks") keepFocus(() => replace("tasks-panel", tasksPanel(project(id))));
}

function status(task) {
  if (task.complete === true) return badge(task.pushed ? "Pushed" : "Complete", "good");
  if (task.waiting_on.length) return badge(`Waits on ${task.waiting_on.join(", ")}`, "warn");
  return task.complete === false ? badge("Open", "info") : badge("Not known yet");
}

function tasksPanel(p) {
  const data = ui.tasks[p.id];
  if (!data) {
    loadTasks(p.id);
    return h("section", { id: "tasks-panel" }, h("p", { class: "muted" }, "Loading the tasks…"));
  }
  if (data.error) return h("section", { id: "tasks-panel" }, h("p", { class: "muted" }, data.error));
  const draft = draftOf(p);
  const byId = new Map(data.tasks.map((t) => [t.id, t]));
  return h("section", { id: "tasks-panel" },
    h("div", { class: "picker" }, picked(p, draft, byId), catalogue(p, draft, data)),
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
    return h("li", { class: "picked-item" },
      h("div", { class: "picked-title" }, h("span", { class: "muted" }, `${index + 1}. `), h("code", {}, id), task ? ` ${task.title}` : " (not in the spec)"),
      h("div", { class: "picked-row" },
        task ? status(task) : null,
        h("button", { class: "small secondary", id: `up-${id}`, "aria-label": `Move ${id} up`, disabled: index === 0, onclick: () => move(index, -1) }, "↑"),
        h("button", { class: "small secondary", id: `down-${id}`, "aria-label": `Move ${id} down`, disabled: index === draft.tasks.length - 1, onclick: () => move(index, 1) }, "↓"),
        h("button", { class: "small secondary", id: `remove-${id}`, "aria-label": `Remove ${id}`, onclick: () => remove(id) }, "Remove")),
      h("details", { open: Object.keys(own).length > 0 },
        h("summary", {}, Object.keys(own).length ? "Own settings" : "Settings for this task"),
        h("div", { class: "fields" },
          h("label", { class: "field" }, "Model", modelField(`task-model-${id}`, own.model, "The project's", agent).map((el) => { el.addEventListener?.("change", (e) => set("model", e.target.value.trim())); return el; })),
          h("label", { class: "field" }, "Effort", (() => { const el = effortField(`task-effort-${id}`, own.effort, "The project's", agent, ui.state.miner.efforts); el.addEventListener("change", (e) => set("effort", e.target.value)); return el; })()),
          h("label", { class: "field" }, "Time limit (minutes)", h("input", { type: "number", id: `task-time-${id}`, min: "1", step: "1", value: own.time_limit_minutes ?? "", placeholder: "None", onchange: (e) => set("time_limit_minutes", e.target.value === "" ? "" : Number(e.target.value)) })),
          h("label", { class: "field" }, "Fix attempts", h("input", { type: "number", id: `task-fixes-${id}`, min: "0", step: "1", value: own.max_fix_rounds ?? "", placeholder: "The project's", onchange: (e) => set("max_fix_rounds", e.target.value === "" ? "" : Number.parseInt(e.target.value, 10)) })))));
  });
  return h("div", { id: "picked" },
    h("h2", {}, `Picked tasks (${draft.tasks.length})`),
    draft.tasks.length ? h("ol", { class: "picked-list" }, items) : h("p", { class: "hint", style: "margin-bottom:16px" }, "None picked, so the agent chooses the most valuable open task itself. Tick tasks on the right to choose them, in order."),
    h("fieldset", {},
      h("legend", {}, "When the picked tasks are done"),
      [["stop", "Stop this project for the round"], ["choose", "Let the agent choose more tasks"]].map(([key, label]) =>
        h("label", { class: "radio" }, h("input", { type: "radio", name: "after-tasks", id: `after-${key}`, value: key, checked: draft.after_tasks === key, onchange: () => { draft.after_tasks = key; changed(p); } }), label))));
}

function rerenderPicked(p) {
  const data = ui.tasks[p.id];
  keepFocus(() => {
    replace("picked", picked(p, draftOf(p), new Map(data.tasks.map((t) => [t.id, t]))));
    changed(p);
  });
}

function catalogue(p, draft, data) {
  const f = ui.filters;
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
            status(t))))) : h("p", { class: "muted", style: "padding:12px" }, "No task matches."));
  };
  const refilter = () => keepFocus(() => replace("task-rows", rows()));
  return h("div", {},
    h("h2", {}, `All tasks (${data.tasks.length})`),
    data.known ? null : h("p", { class: "hint", style: "margin-bottom:8px" }, "Which tasks are complete shows once its round's base results are known."),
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
    h("p", { class: "hint", style: "margin-bottom:12px" }, "Empty fields use the miner's defaults, set on the overview. A picked task can set its own on the Tasks tab."),
    h("div", { class: "fields" },
      h("label", { class: "field" }, "Model", model),
      h("label", { class: "field" }, "Effort", effort),
      h("label", { class: "field" }, "Time in a round (minutes)", h("input", { type: "number", id: "project-time", min: "1", step: "1", value: draft.time_limit_minutes ?? "", placeholder: d.time_limit_minutes ? `The miner's: ${d.time_limit_minutes}` : "Until the round closes", onchange: (e) => set("time_limit_minutes", e.target.value === "" ? "" : Number(e.target.value)) })),
      h("label", { class: "field" }, "Fix attempts after a failed check", h("input", { type: "number", id: "project-fixes", min: "0", step: "1", value: draft.max_fix_rounds ?? "", placeholder: `The miner's: ${d.max_fix_rounds}`, onchange: (e) => set("max_fix_rounds", e.target.value === "" ? "" : Number.parseInt(e.target.value, 10)) }))),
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
      h("td", {}, h("button", { class: "small secondary", id: `record-${r.number}`, onclick: () => showRecord(p, r.number) }, "Details"))));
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
    h("div", { class: "head" }, h("h2", { id: "check-title" }, "The latest check"), h("div", { class: "actions" }, h("button", { class: "secondary", id: "check-load", onclick: () => showCheck(p) }, c ? "Reload" : "Show it"))),
    !c ? h("p", { class: "hint" }, "Its summary and the end of each step's log.") : c.error ? h("p", { class: "muted" }, c.error) :
      h("div", { class: "stack" }, c.report ? h("pre", {}, c.report) : h("p", { class: "muted" }, "No check has run for this project yet."), c.logs.map((log) => h("details", {}, h("summary", {}, log.name), h("pre", {}, log.tail || "Empty")))));
}

function historyPanel(p) {
  return h("div", { class: "stack" }, h("section", {}, h("h2", {}, "Tasks in this round"), historyTable(p)), recordView(), lastCheck(p));
}

// Rendering and refreshing

function mainView() {
  if (ui.view === "overview" || !project(ui.view)) return h("div", { class: "stack" }, overviewLive(), minerSettings());
  return projectView(project(ui.view));
}

function render() {
  if (!ui.state) return;
  keepFocus(() => root.replaceChildren(
    h("header", {}, h("strong", {}, "Agent miner"), h("span", { class: "muted" }, document.title.replace("Agent miner: ", "")), headerStatus()),
    h("div", { class: "layout" }, sidebar(), h("main", { id: "main" }, mainView()))));
  refreshOutput();
}

function refresh() {
  keepFocus(() => {
    replace("header-status", headerStatus());
    replace("sidebar", sidebar());
    if (ui.view === "overview" || !project(ui.view)) {
      const messages = document.getElementById("messages");
      const atEnd = !messages || messages.scrollTop + messages.clientHeight >= messages.scrollHeight - 8;
      replace("overview-live", overviewLive());
      const again = document.getElementById("messages");
      if (again && atEnd) again.scrollTop = again.scrollHeight;
      return;
    }
    const p = project(ui.view);
    replace("project-head", projectHead(p));
    if (ui.tab === "history") replace("history", historyTable(p));
  });
}

async function refreshOutput() {
  const p = ui.state && project(ui.view);
  const pane = document.getElementById("output");
  if (!p || ui.tab !== "output" || !pane) return;
  try {
    const text = (await api(`/api/projects/${p.id}/output`)).text;
    const again = document.getElementById("output");
    if (!again) return;
    const atEnd = again.textContent === "Loading…" || again.scrollTop + again.clientHeight >= again.scrollHeight - 8;
    if (again.textContent !== (text || "The agent has not written anything yet.")) again.textContent = text || "The agent has not written anything yet.";
    if (atEnd) again.scrollTop = again.scrollHeight;
  } catch {}
}

async function poll() {
  const selection = document.getSelection();
  const selecting = selection && !selection.isCollapsed;
  try {
    const first = !ui.state;
    ui.state = await api("/api/state");
    ui.offline = false;
    if (first) render();
    else if (!selecting) refresh();
  } catch {
    ui.offline = true;
    const badgeEl = document.getElementById("offline");
    if (badgeEl) badgeEl.hidden = false;
    return;
  }
  if (!selecting) refreshOutput();
}

poll();
setInterval(poll, 2000);
"""


def page_html(*, title: str, repo: Path, token: str, nonce: str) -> str:
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<meta name="miner-token" content="{escape(token)}">'
        f"<title>Agent miner: {escape(title)}</title><style>{theme_css(repo)}{STYLE}</style>"
        '</head><body><div id="app"><p class="loading">Loading the miner\'s page…</p></div>'
        '<div id="notice" role="status" aria-live="polite"></div>'
        f'<script nonce="{escape(nonce)}">{SCRIPT}</script></body></html>'
    )
