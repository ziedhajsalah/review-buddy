/**
 * Minimal stand-in for the React app so the hook->server->browser loop is
 * testable before Phase 1 step 5 (the real viewer) is built. Fetches
 * /api/review and renders the prologue + chapter list with a Done button.
 */
export function placeholderHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Review Buddy</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 15px/1.5 ui-sans-serif, system-ui, sans-serif; margin: 0; padding: 2rem;
         max-width: 960px; margin-inline: auto; }
  h1 { font-size: 1.4rem; } h2 { font-size: 1.1rem; margin-top: 2rem; }
  .risk { font-size: .72rem; font-weight: 700; padding: .1rem .45rem; border-radius: 999px;
          text-transform: uppercase; letter-spacing: .03em; }
  .High { background:#fde2e1; color:#b42318; } .Medium { background:#fef0c7; color:#b54708; }
  .Low { background:#dcfae6; color:#067647; }
  .chapter { border:1px solid #e3e3e3; border-radius:10px; padding:1rem; margin:.6rem 0; }
  .meta { color:#888; font-size:.85rem; }
  pre { background:#f5f5f5; padding:1rem; border-radius:8px; overflow:auto; font-size:12px; }
  button { font-size:1rem; padding:.6rem 1.4rem; border-radius:8px; border:0;
           background:#1f6feb; color:#fff; cursor:pointer; margin-top:2rem; }
  ul { padding-left:1.1rem; }
</style>
</head>
<body>
  <div id="app">Loading review…</div>
  <button id="done">Done — return to agent</button>
<script type="module">
  const esc = (s) => String(s ?? "").replace(/[&<>]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
  const riskClass = (x) => (["Low","Medium","High"].includes(x) ? x : "Low");
  const token = new URLSearchParams(location.search).get("token") || "";
  const authHeaders = { "x-review-buddy-token": token };
  const r = await (await fetch("/api/review", { headers: authHeaders })).json();
  const kc = r.prologue.key_changes.map(k => '<li><b>'+esc(k.headline)+'</b> — '+esc(k.detail)+'</li>').join("");
  const chapters = r.chapters.map(c =>
    '<div class="chapter"><span class="risk '+riskClass(c.risk)+'">'+esc(c.risk)+'</span> '+
    '<b>'+esc(c.title)+'</b> <span class="meta">+'+c.additions+' −'+c.deletions+
    ' · '+c.fileCount+' file(s)</span><p>'+esc(c.description)+'</p></div>').join("");
  document.getElementById("app").innerHTML =
    '<h1>'+esc(r.pr.title)+'</h1>'+
    '<p class="meta">'+esc(r.pr.author)+' · '+esc(r.pr.base)+' ← '+esc(r.pr.head)+
    ' · +'+r.stats.additions+' −'+r.stats.deletions+' across '+r.stats.filesChanged+' file(s)'+
    (r.meta.aiGenerated ? ' · <b>AI-generated</b> by '+esc(r.meta.generatedBy) : '')+'</p>'+
    '<h2>Why</h2><p>'+esc(r.prologue.why)+'</p>'+
    '<h2>What</h2><p>'+esc(r.prologue.what)+'</p>'+
    '<h2>Key changes</h2><ul>'+kc+'</ul>'+
    '<h2>Review focus</h2><p>'+esc(r.prologue.review_focus.summary)+
    ' <code>'+esc(r.prologue.review_focus.file)+'</code></p>'+
    '<h2>Chapters</h2>'+chapters;
  document.getElementById("done").onclick = async () => {
    await fetch("/api/done", { method: "POST", headers: {"content-type":"application/json", ...authHeaders}, body: "{}" });
    document.body.innerHTML = "<h1>Review submitted. You can close this tab.</h1>";
  };
</script>
</body>
</html>`;
}
