"""The styles the dev sim's pages and the agent miner's page share, written with Openware's
tokens, and the tone of each status badge. Each page puts BASE first and its own layout after it,
so the same control and the same status look alike on both."""

BASE = """
*{box-sizing:border-box}
body{margin:0;background:var(--openware-bg);color:var(--openware-text);font:var(--openware-font-size-md)/var(--openware-line-height) var(--openware-font-sans)}
dl{display:grid;grid-template-columns:max-content 1fr;gap:var(--openware-space-1) var(--openware-space-4);margin:0}
dt{color:var(--openware-text-muted)}dd{margin:0;min-width:0;overflow-wrap:anywhere}
.table{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:var(--openware-font-size-sm)}
th,td{text-align:left;padding:var(--openware-space-2) var(--openware-space-3);border-bottom:1px solid var(--openware-border);vertical-align:top}
th{color:var(--openware-text-muted);font-weight:var(--openware-font-weight-medium)}
td.number,th.number{text-align:right;font-variant-numeric:tabular-nums}
code,pre{font-family:var(--openware-font-mono);font-size:var(--openware-font-size-sm)}
.badge{display:inline-block;padding:0 var(--openware-space-2);border-radius:var(--openware-radius-full);font-size:var(--openware-font-size-xs);font-weight:var(--openware-font-weight-medium);background:var(--openware-surface-sunken);color:var(--openware-text-muted);border:1px solid var(--openware-border)}
.good{background:var(--openware-success-subtle);color:var(--openware-success);border-color:transparent}
.bad{background:var(--openware-danger-subtle);color:var(--openware-danger);border-color:transparent}
.warn{background:var(--openware-warning-subtle);color:var(--openware-warning);border-color:transparent}
.info{background:var(--openware-info-subtle);color:var(--openware-info);border-color:transparent}
.muted{color:var(--openware-text-muted)}
input:where(:not([type=checkbox],[type=radio])),select{height:var(--openware-control-height);padding:0 var(--openware-space-3);border:1px solid var(--openware-border-strong);border-radius:var(--openware-radius);background:var(--openware-surface);color:var(--openware-text);font:inherit}
button{height:var(--openware-control-height);padding:0 var(--openware-space-4);border:1px solid var(--openware-border-strong);border-radius:var(--openware-radius);background:var(--openware-surface);color:var(--openware-text);font:inherit;font-weight:var(--openware-font-weight-medium);cursor:pointer}
button:hover:enabled{background:var(--openware-surface-hover)}
button.primary{background:var(--openware-accent-fill);color:var(--openware-accent-fill-text);border-color:transparent}
button.primary:hover:enabled{background:var(--openware-accent-fill-hover)}
button.danger{background:var(--openware-danger-fill);color:var(--openware-danger-fill-text);border-color:transparent}
button.danger:hover:enabled{background:var(--openware-danger-fill-hover)}
button:disabled{background:var(--openware-surface-hover);color:var(--openware-text-subtle);border-color:transparent;cursor:not-allowed}
"""

TONES: dict[str, str] = {
    **dict.fromkeys(("passed", "scored", "done", "open", "merged"), "good"),
    **dict.fromkeys(("failed", "error", "refused"), "bad"),
    **dict.fromkeys(("evaluating", "running", "queued", "missing"), "warn"),
}
"""The badge class of each status of a round, a submission or a check; others have none."""


def tone(status: str) -> str:
    return TONES.get(status, "")
