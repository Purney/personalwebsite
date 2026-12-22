export const brand = '<span class="wordmark">William Purnell<span>AI Automation Developer</span></span>';

export const workspaceStyle = `
@font-face{font-family:Inter;src:url('/fonts/inter-latin.woff2') format('woff2');font-style:normal;font-weight:100 900;font-display:swap}
*{box-sizing:border-box}
:root{color-scheme:dark;--accent:#22d3ee;--label:#fbbf24;--paper:#f8fafc;--ink:#050a17;--panel:#0b1426;--line:#2b3951;--muted:#cbd5e1}
body{margin:0;min-height:100svh;color:var(--paper);font:1rem/1.55 Inter,"Helvetica Neue",Arial,sans-serif;
background:radial-gradient(circle at top left,rgba(34,211,238,.12),transparent 30rem),radial-gradient(circle at top right,rgba(168,85,247,.16),transparent 32rem),var(--ink)}
body .wordmark{display:inline-flex;flex-direction:column;gap:.15rem;color:var(--paper);font-weight:700;font-size:1.125rem;line-height:1.35;letter-spacing:.04em}
.wordmark span{font-weight:500;font-size:.75rem;letter-spacing:0;color:var(--muted)}
a{color:var(--accent);text-underline-offset:.23em}
a:hover{text-decoration-thickness:2px;color:white}
:focus-visible{outline:2px solid var(--accent);outline-offset:4px}
[data-step][tabindex="-1"]:focus{outline:none}
button,input,select,textarea{font:inherit;max-width:100%;accent-color:var(--accent)}
button{min-height:44px;cursor:pointer;border-radius:0}
button:hover{filter:brightness(1.12)}
button:disabled{cursor:default;opacity:.7}
h1,h2,h3{line-height:1.2;text-wrap:balance;overflow-wrap:anywhere;font-weight:600}
h1{font-size:clamp(2rem,4vw,2.875rem);letter-spacing:-.045em;margin:.8rem 0}
h2{letter-spacing:-.03em}
p{color:var(--muted)}
summary{cursor:pointer}
summary::marker{color:var(--accent)}
summary::-webkit-details-marker{color:var(--accent)}
:target{scroll-margin:1.2rem}
.skip{position:absolute;left:1rem;top:-10rem;background:var(--ink);padding:1rem;z-index:3}
.skip:focus{top:1rem}
.entry{display:grid;place-items:center;padding:clamp(.85rem,4vw,2.5rem)}
.entry main{width:min(100%,33rem);min-width:0;border:1px solid var(--line);background:linear-gradient(135deg,#0a1b2c,#10162b 42%,#07111f 78%);padding:clamp(1.25rem,6vw,2.75rem)}
.entry .wordmark{display:flex;padding-bottom:1.5rem;border-bottom:1px solid var(--line);margin-bottom:2rem}
.entry h1{line-height:1.08}
.entry:has([data-step]:not([hidden]):not(#start)) h1,.focus small{display:block;font-size:.75rem;line-height:1.5;letter-spacing:.2em;text-transform:uppercase;font-weight:650;color:var(--label);margin:0 0 .9rem}
.portal main>h1{margin:0 0 1.5rem}
.entry [data-step] h2{font-size:clamp(2rem,8vw,2.75rem);line-height:1.08;letter-spacing:-.045em;margin:0 0 1.35rem;text-wrap:initial}
.entry h2 em{color:var(--accent);font-style:normal}
.entry p{line-height:1.65}
.entry button,.portal .focus a,.open,.portal main>div form:not([data-task]) button{
  background:var(--accent);color:#020617;border:0;border-radius:0;padding:.92rem 1.25rem;font-size:.875rem;
  line-height:1.4;letter-spacing:.12em;text-transform:uppercase;font-weight:650;text-align:center;text-decoration:none}
.entry button{width:100%;margin-top:.65rem}
.entry button:hover,.portal .focus a:hover,.portal main>div form:not([data-task]) button:hover{background:white;box-shadow:0 0 22px #22d3ee30}
.entry input[name=code]{display:block;width:100%;padding:.75rem;margin:.4rem 0;border:1px solid #8395ae;background:var(--ink);color:var(--paper)}
.entry input,.entry select{font-size:1rem}
.entry summary{padding:.65rem 0;font-weight:600;min-height:44px}
.portal progress{display:block;width:100%;height:.5rem;margin:.75rem 0 1.25rem;accent-color:var(--accent)}
.entry details{border-top:1px solid var(--line);margin-top:1.5rem;padding-top:.8rem;font-size:.94rem}
.entry #back{display:inline-block;font-size:.9rem;color:var(--muted);padding:.6rem 0}
.entry p:has(#back){margin:.25rem 0 0}
.entry code{display:block;overflow-wrap:anywhere;user-select:all}
.entry strong{color:var(--paper)}
@media print{.skip,.appbar,.jump,.entry button{display:none!important}}
`;
