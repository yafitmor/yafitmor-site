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

  // One commit for many files: [{path, content}] or [{path, remove:true}] -> one commit with "[skip netlify]".
  async function commitFiles(files, message) {
    const ref = await gh(`/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
    const head = await gh(`/repos/${OWNER}/${REPO}/git/commits/${ref.object.sha}`);
    const tree = await gh(`/repos/${OWNER}/${REPO}/git/trees`, {
      method: "POST",
      // {path, content} writes a file; {path, remove: true} deletes it
      body: JSON.stringify({ base_tree: head.tree.sha, tree: files.map(f => f.remove ? { path: f.path, mode: "100644", type: "blob", sha: null } : { path: f.path, mode: "100644", type: "blob", content: f.content }) })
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

  // Decap's per-card button says "פרסום" in Hebrew. Here it only saves, so call it "שמירה".
  function renameSaveButtons(CMS) {
    try {
      const he = JSON.parse(JSON.stringify(CMS.getLocale("he") || {}));
      he.editor = he.editor || {}; he.editor.editorToolbar = he.editor.editorToolbar || {};
      Object.assign(he.editor.editorToolbar, {
        publish: "שמירה", publishing: "שומרת…", published: "נשמר", publishNow: "שמירה",
        publishAndCreateNew: "שמירה ופתיחת חדש", publishAndDuplicate: "שמירה ושכפול",
        deletePublishedEntry: "מחיקה", ready: "מוכן"
      });
      CMS.registerLocale("he", he);
    } catch (e) {}
  }

  // Slim bar across the top of the screen: status, one "פרסום לאתר" button and the links.
  // The admin app is moved down under the bar, so nothing on the page is hidden.
  function mountTopBar(opts = {}) {
    const links = opts.links || [];
    const st = document.createElement("style");
    st.textContent = `
      #ymTop{position:fixed;top:0;left:0;right:0;z-index:2147483000;background:#1e1f20;color:#fff;direction:rtl;
        font:500 14px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:8px 16px}
      #ymTop b.ym-brand{letter-spacing:.14em;font-size:13px;margin-left:6px}
      #ymTop .ym-st{color:#e8e4dc}
      #ymTop .ym-st b{color:#fff}
      #ymTop button{font:inherit;background:#f4f2ee;color:#1e1f20;border:0;border-radius:6px;padding:8px 16px;cursor:pointer;font-weight:600}
      #ymTop button:disabled{opacity:.45;cursor:default}
      #ymTop .ym-links{margin-right:auto;display:flex;gap:14px;flex-wrap:wrap}
      #ymTop .ym-links a{color:#fff;text-decoration:none;border-bottom:1px solid rgba(255,255,255,.4);padding-bottom:1px}
      #ymTop .ym-links a.on{border-bottom-color:#fff}
      @media(max-width:640px){
        #ymTop{gap:6px 10px;padding:6px 10px;font-size:13px}
        #ymTop b.ym-brand{display:none}
        #ymTop button{padding:7px 12px}
        #ymTop .ym-links{gap:10px;margin-right:0;width:100%}
        #ymTop .ym-st .ym-long{display:none}
      }
      body.ym-shift #nc-root{position:fixed;left:0;right:0;bottom:0;top:var(--ymTop,52px);overflow:auto;transform:translateZ(0)}
      body.ym-pad{padding-top:var(--ymTop,52px)}`;
    document.head.appendChild(st);
    const bar = document.createElement("div");
    bar.id = "ymTop";
    bar.innerHTML = `<b class="ym-brand">YAFIT MOR</b>
      ${opts.publish === false ? "" : `<span class="ym-st" id="ymPend">בודקת שינויים…</span><button id="ymPub" type="button">פרסום לאתר</button>`}
      <span class="ym-links">${links.map(l => `<a href="${l.href}"${l.blank ? ' target="_blank" rel="noopener"' : ""}${l.on ? ' class="on"' : ""}>${l.text}</a>`).join("")}</span>`;
    document.body.prepend(bar);
    document.body.classList.add(opts.shift === "pad" ? "ym-pad" : "ym-shift");
    const fit = () => document.documentElement.style.setProperty("--ymTop", bar.offsetHeight + "px");
    fit(); window.addEventListener("resize", fit);
    if (opts.publish === false) return () => {};

    const pe = bar.querySelector("#ymPend"), btn = bar.querySelector("#ymPub");
    let busyUntil = 0;
    async function refresh() {
      if (Date.now() < busyUntil) return;
      if (!token()) { pe.textContent = "צריך להתחבר כדי לפרסם"; btn.disabled = true; return; }
      try {
        const n = await pending();
        btn.disabled = n === 0;
        pe.innerHTML = n === 0 ? "✓ הכול באתר" : `<b>${n}</b> ${n === 1 ? "שמירה ממתינה" : "שמירות ממתינות"}<span class="ym-long"> לפרסום</span>`;
      } catch (e) { pe.textContent = "לא הצלחתי לבדוק שינויים"; }
      fit();
    }
    btn.addEventListener("click", async () => {
      btn.disabled = true; btn.textContent = "מפרסמת…";
      try {
        await publishNow();
        busyUntil = Date.now() + 15000;
        pe.textContent = "✓ נשלח לפרסום. האתר יתעדכן בעוד 2–3 דקות.";
      } catch (e) {
        pe.textContent = "הפרסום לא הצליח. נסי שוב בעוד רגע."; btn.disabled = false;
      }
      btn.textContent = "פרסום לאתר"; fit();
    });
    refresh(); setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return refresh;
  }

  window.YM = { token, gh, pending, publishNow, commitFiles, loadPieces, mountTopBar, renameSaveButtons };
})();
