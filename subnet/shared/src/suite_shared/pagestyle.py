"""The styles the dev sim's pages and the agent miner's page share, written with the suite's
tokens, and the tone of each status badge. Each page puts BASE first and its own layout after it,
so the same control and the same status look alike on both."""

BASE = """
*{box-sizing:border-box}
body{margin:0;background:var(--suite-bg);color:var(--suite-text);font:var(--suite-font-size-md)/var(--suite-line-height) var(--suite-font-sans)}
dl{display:grid;grid-template-columns:max-content 1fr;gap:var(--suite-space-1) var(--suite-space-4);margin:0}
dt{color:var(--suite-text-muted)}dd{margin:0;min-width:0;overflow-wrap:anywhere}
.table{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:var(--suite-font-size-sm)}
th,td{text-align:left;padding:var(--suite-space-2) var(--suite-space-3);border-bottom:1px solid var(--suite-border);vertical-align:top}
th{color:var(--suite-text-muted);font-weight:var(--suite-font-weight-medium)}
td.number,th.number{text-align:right;font-variant-numeric:tabular-nums}
code,pre{font-family:var(--suite-font-mono);font-size:var(--suite-font-size-sm)}
.badge{display:inline-block;padding:0 var(--suite-space-2);border-radius:var(--suite-radius-full);font-size:var(--suite-font-size-xs);font-weight:var(--suite-font-weight-medium);background:var(--suite-surface-sunken);color:var(--suite-text-muted);border:1px solid var(--suite-border)}
.good{background:var(--suite-success-subtle);color:var(--suite-success);border-color:transparent}
.bad{background:var(--suite-danger-subtle);color:var(--suite-danger);border-color:transparent}
.warn{background:var(--suite-warning-subtle);color:var(--suite-warning);border-color:transparent}
.info{background:var(--suite-info-subtle);color:var(--suite-info);border-color:transparent}
.muted{color:var(--suite-text-muted)}
input:where(:not([type=checkbox],[type=radio])),select{height:var(--suite-control-height);padding:0 var(--suite-space-3);border:1px solid var(--suite-border-strong);border-radius:var(--suite-radius);background:var(--suite-surface);color:var(--suite-text);font:inherit}
button{height:var(--suite-control-height);padding:0 var(--suite-space-4);border:1px solid var(--suite-border-strong);border-radius:var(--suite-radius);background:var(--suite-surface);color:var(--suite-text);font:inherit;font-weight:var(--suite-font-weight-medium);cursor:pointer}
button:hover:enabled{background:var(--suite-surface-hover)}
button.primary{background:var(--suite-accent-fill);color:var(--suite-accent-fill-text);border-color:transparent}
button.primary:hover:enabled{background:var(--suite-accent-fill-hover)}
button.danger{background:var(--suite-danger-fill);color:var(--suite-danger-fill-text);border-color:transparent}
button.danger:hover:enabled{background:var(--suite-danger-fill-hover)}
button:disabled{background:var(--suite-surface-hover);color:var(--suite-text-subtle);border-color:transparent;cursor:not-allowed}
"""

TONES: dict[str, str] = {
    **dict.fromkeys(("passed", "scored", "done", "open", "merged"), "good"),
    **dict.fromkeys(("failed", "error"), "bad"),
    **dict.fromkeys(("evaluating", "running", "queued", "missing"), "warn"),
}
"""The badge class of each status of a round, a submission or a check; others have none."""


def tone(status: str) -> str:
    return TONES.get(status, "")
