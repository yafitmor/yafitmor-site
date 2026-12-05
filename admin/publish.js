// YAFIT MOR · publishing helpers shared by /admin and /admin/bulk
// Saves in the admin are committed with "[skip netlify]", so they do NOT publish the site
// (and cost no Netlify credits). The site is published only when "פרסום לאתר" is pressed:
// that writes content/publish.json in a normal commit, which starts one Netlify deploy.
(function () {
  const OWNER = "yafitmor", REPO = "yafitmor-site", BRANCH = "main";
  const API = "https://api.github.com";
  const SKIP = "[skip netlify]";

  function token() {
    try {
      const u = JSON.parse(localStorage.getItem("decap-cms-user") || localStorage.getItem("netlify-cms-user") || "{}");
      return u.token || "";
    } catch (e) { return ""; }
  }
  async function gh(path, opts = {}) {
    const t = token();
    if (!t) throw new Error("NO_LOGIN");
    const r = await fetch(path.startsWith("http") ? path : API + path, {
      ...opts,
      headers: { Authorization: "token " + t, Accept: "application/vnd.github+json", "Content-Type": "application/json", ...(opts.headers || {}) },
      cache: "no-store"
    });
    if (r.status === 404 && opts.allow404) return null;
    if (!r.ok) throw new Error("GITHUB_" + r.status);
    return r.status === 204 ? null : r.json();
  }
  const b64 = s => btoa(unescape(encodeURIComponent(s)));

  // Saves since the last publish (commits on main whose message has "[skip netlify]",
  // counted back to the most recent commit without it).
  async function pending() {
    const list = await gh(`/repos/${OWNER}/${REPO}/commits?sha=${BRANCH}&per_page=100`);
    let n = 0;
    for (const c of list) {
      if ((c.commit.message || "").includes(SKIP)) n++; else break;
    }
    return n;
  }

  async function publishNow() {
    const path = `/repos/${OWNER}/${REPO}/contents/content/publish.json`;
    const cur = await gh(path + `?ref=${BRANCH}`, { allow404: true });
    const body = JSON.stringify({ published_at: new Date().toISOString() }, null, 2) + "\n";
    await gh(path, {
      method: "PUT",
      body: JSON.stringify({ message: "פרסום לאתר", content: b64(body), branch: BRANCH, ...(cur ? { sha: cur.sha } : {}) })
    });
  }

  // One commit for many files: [{path, content}] -> commit with "[skip netlify]".
  async function commitFiles(files, message) {
    const ref = await gh(`/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
    const head = await gh(`/repos/${OWNER}/${REPO}/git/commits/${ref.object.sha}`);
    const tree = await gh(`/repos/${OWNER}/${REPO}/git/trees`, {
      method: "POST",
      body: JSON.stringify({ base_tree: head.tree.sha, tree: files.map(f => ({ path: f.path, mode: "100644", type: "blob", content: f.content })) })
    });
    const commit = await gh(`/repos/${OWNER}/${REPO}/git/commits`, {
      method: "POST",
      body: JSON.stringify({ message: message + " " + SKIP, tree: tree.sha, parents: [ref.object.sha] })
    });
    await gh(`/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
    return commit.sha;
  }

  // All pieces straight from the repo in one request (name, text).
  async function loadPieces() {
    const q = `{repository(owner:"${OWNER}",name:"${REPO}"){object(expression:"${BRANCH}:content/pieces"){... on Tree{entries{name object{... on Blob{text}}}}}}}`;
    const t = token();
    if (!t) throw new Error("NO_LOGIN");
    const r = await fetch(API + "/graphql", { method: "POST", headers: { Authorization: "bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify({ query: q }) });
    const j = await r.json();
    const es = (((j.data || {}).repository || {}).object || {}).entries || [];
    return es.filter(e => e.name.endsWith(".json")).map(e => {
      let d = {}; try { d = JSON.parse(e.object.text); } catch (x) {}
      return { file: "content/pieces/" + e.name, data: d };
    });
  }

  // Floating "publish" panel. Pass the element to fill.
  function mountPublishBar(el) {
    const css = "font:500 14px/1.3 -apple-system,Segoe UI,Roboto,Arial,sans-serif";
    el.innerHTML = `<div style="background:#fff;border:1px solid #1e1f20;border-radius:8px;padding:12px 14px;max-width:250px;${css};direction:rtl;text-align:right">
      <div id="ymPend" style="margin-bottom:10px;color:#1e1f20">בודקת שינויים…</div>
      <button id="ymPub" type="button" style="width:100%;background:#1e1f20;color:#fff;border:0;border-radius:6px;padding:11px 12px;${css};cursor:pointer">פרסום לאתר</button>
      <div style="margin-top:8px;font-size:12px;color:#77746e">שמירה בכרטיס לא עולה לאתר. כשסיימת כמה שינויים, לוחצים כאן פעם אחת.</div></div>`;
    const pe = el.querySelector("#ymPend"), btn = el.querySelector("#ymPub");
    let busyUntil = 0;
    async function refresh() {
      if (Date.now() < busyUntil) return;
      if (!token()) { pe.textContent = "צריך להתחבר כדי לפרסם"; btn.disabled = true; btn.style.opacity = .5; return; }
      try {
        const n = await pending();
        btn.disabled = n === 0; btn.style.opacity = n === 0 ? .5 : 1;
        pe.innerHTML = n === 0 ? "✓ הכול כבר באתר" : `<b>${n}</b> ${n === 1 ? "שמירה ממתינה" : "שמירות ממתינות"} לפרסום`;
      } catch (e) { pe.textContent = "לא הצלחתי לבדוק שינויים"; }
    }
    btn.addEventListener("click", async () => {
      btn.disabled = true; btn.textContent = "מפרסמת…";
      try {
        await publishNow();
        busyUntil = Date.now() + 15000;
        pe.innerHTML = "✓ נשלח לפרסום. האתר יתעדכן בעוד 2–3 דקות.";
        btn.textContent = "פרסום לאתר";
      } catch (e) {
        pe.textContent = "הפרסום לא הצליח. נסי שוב בעוד רגע.";
        btn.textContent = "פרסום לאתר"; btn.disabled = false;
      }
    });
    refresh(); setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return refresh;
  }

  window.YM = { token, pending, publishNow, commitFiles, loadPieces, mountPublishBar };
})();
