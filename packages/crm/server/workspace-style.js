export const brand = '<span class="wordmark"><span aria-hidden="true">WP</span> William Purnell</span>';

export const workspaceStyle = `
*{box-sizing:border-box}
:root{color-scheme:dark;--gold:#ffc83d;--paper:#f4f6fb;--ink:#0a101d;--panel:#121d30;--line:#304058;--muted:#b9c8df}
body{margin:0;background:var(--ink);color:var(--paper);font:1rem/1.55 "Segoe UI",system-ui,sans-serif}
body .wordmark{display:inline-flex;align-items:center;gap:.8rem;color:var(--paper);font-weight:650;font-size:1.05rem;white-space:nowrap}
.wordmark span{display:inline-grid;place-items:center;width:2.35rem;height:2.35rem;background:var(--gold);color:var(--ink);font-size:1rem;font-weight:850;letter-spacing:-.07em;border-radius:.65rem .65rem .15rem .65rem}
a{color:#ffda77;text-underline-offset:.23em}
a:hover{text-decoration-thickness:2px;color:white}
:focus-visible{outline:3px solid var(--gold);outline-offset:4px}
button,input,select,textarea{font:inherit;max-width:100%;accent-color:var(--gold)}
button{min-height:44px;cursor:pointer;border-radius:.55rem}
button:hover{filter:brightness(1.12)}
button:disabled{cursor:default;opacity:.7}
h1,h2,h3{line-height:1.22;text-wrap:balance;overflow-wrap:anywhere}
h1{font-size:clamp(1.85rem,4vw,2.6rem);letter-spacing:-.04em;margin:.8rem 0}
h2{letter-spacing:-.025em}
p{color:var(--muted)}
summary{cursor:pointer}
summary::marker{color:var(--gold)}
:target{scroll-margin:1.2rem;outline:2px solid var(--gold);outline-offset:4px}
.skip{position:absolute;left:1rem;top:-10rem;background:var(--ink);padding:1rem;z-index:3}
.skip:focus{top:1rem}
.entry{display:grid;place-items:center;min-height:100svh;padding:1rem;background:radial-gradient(ellipse at top,#192942,transparent 72%),var(--ink)}
.entry main{width:min(100%,29rem);min-width:0;border:1px solid var(--line);border-radius:1.25rem;background:var(--panel);padding:clamp(1.35rem,5vw,2.5rem);box-shadow:0 1.4rem 4rem #02061066}
.entry .wordmark{margin-bottom:1.6rem}
.entry button{width:100%;margin-top:.8rem;font-weight:700;background:var(--gold);color:var(--ink);border:0;padding:.85rem}
.entry button[name=provider]{background:#f4f6fb;color:#111b2b;min-height:48px}
.entry button[value=passkey],.entry button[value=register]{background:var(--gold)}
.entry input[name=code]{display:block;width:100%;padding:.75rem;margin:.4rem 0;border:1px solid #8395ae;border-radius:.55rem;background:var(--ink);color:var(--paper)}
.entry summary{padding:.65rem 0;font-weight:650}
.portal progress{display:block;width:100%;height:1rem;margin:.6rem 0;accent-color:var(--gold)}
.entry details{border-top:1px solid var(--line);margin-top:1.5rem;padding-top:1rem;font-size:.94rem}
.entry code{display:block;overflow-wrap:anywhere;user-select:all}
.entry strong{color:var(--gold)}
@media print{.skip,.appbar,.jump,.entry button{display:none!important}}
`;
