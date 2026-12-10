"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 2400); };
let TOKEN = sessionStorage.getItem("adminToken") || "";

async function call(path, opt = {}) {
  const r = await fetch(path, { ...opt, headers: { "x-admin-token": TOKEN, "Content-Type": "application/json", ...(opt.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
  return j;
}
function show(ok) {
  $("#gate").classList.toggle("hide", ok);
  $("#dash").classList.toggle("hide", !ok);
  $("#logoutBtn").classList.toggle("hide", !ok);
}
async function refresh() {
  try {
    const [stats, health, users] = await Promise.all([
      call("/api/admin/stats"), fetch("/api/health").then(r => r.json()), call("/api/admin/users"),
    ]);
    $("#lastUpdate").textContent = "آخر تحديث: " + new Date().toLocaleTimeString("ar");
    $("#stats").innerHTML = [
      ["المستخدمون", stats.users], ["المفضلة", stats.favorites], ["مواضع المشاهدة", stats.progress],
      ["الكاش (ذاكرة)", stats.cache.memory], ["نسبة إصابة الكاش", (stats.cache.hitRate || 0) + "%"],
      ["مدة التشغيل", Math.round(stats.uptime / 60) + " د"],
    ].map(([k, v]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join("");

    const src = health.sources || {};
    $("#srcAt").textContent = "الإصدار " + health.version;
    $("#sources").innerHTML = Object.entries(src).map(([k, v]) =>
      `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)">
        <span><span class="okdot" style="background:${v.ok ? "var(--ok)" : "var(--err)"}"></span>${esc(v.name || k)}</span>
        <span class="mini">${v.ok ? v.ms + " مللي ثانية" : "غير متاح"}</span></div>`).join("");

    $("#userCount").textContent = users.count + " حساب";
    $("#users").innerHTML = `<thead><tr><th>البريد</th><th>الاسم</th><th>مفضلة</th><th>مشاهدة</th><th>تاريخ</th><th></th></tr></thead><tbody>` +
      users.users.map(u => `<tr>
        <td>${esc(u.email)}</td><td>${esc(u.name || "—")}</td>
        <td>${u.favorites}</td><td>${u.progress}</td>
        <td class="mini">${esc((u.createdAt || "").slice(0, 10))}</td>
        <td><button class="btn ghost danger" data-del="${esc(u.id)}" style="padding:5px 10px;font-size:11px">حذف</button></td>
      </tr>`).join("") + `</tbody>`;
    $("#users").querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => {
      if (!confirm("حذف هذا المستخدم نهائيًا؟")) return;
      try { await call("/api/admin/users/" + encodeURIComponent(b.dataset.del) + "/delete", { method: "POST" }); toast("تم الحذف"); refresh(); }
      catch (e) { toast(e.message); }
    }));
  } catch (e) {
    if (/403|401|token/.test(e.message)) { show(false); $("#gateMsg").textContent = "الرمز غير صحيح"; }
    else toast(e.message);
  }
}
$("#loginBtn").addEventListener("click", async () => {
  TOKEN = $("#token").value.trim();
  try {
    await call("/api/admin/stats");
    sessionStorage.setItem("adminToken", TOKEN);
    show(true); refresh();
  } catch (e) { $("#gateMsg").textContent = "الرمز غير صحيح"; }
});
$("#logoutBtn").addEventListener("click", () => { sessionStorage.removeItem("adminToken"); TOKEN = ""; show(false); });
$("#clearCache").addEventListener("click", async () => {
  try { await call("/api/admin/cache/clear", { method: "POST" }); toast("تم تفريغ الكاش"); refresh(); }
  catch (e) { toast(e.message); }
});
$("#ingestBtn").addEventListener("click", async () => {
  const q = $("#ingestQ").value.trim(); if (!q) return;
  $("#ingestOut").innerHTML = '<div class="mini">جارٍ الفحص…</div>';
  try {
    const r = await call("/api/admin/ingest?q=" + encodeURIComponent(q));
    $("#ingestOut").innerHTML = `<div class="mini" style="margin-bottom:8px">إجمالي النتائج: ${r.total}</div>` +
      `<table class="tbl"><thead><tr><th>العنوان</th><th>السنة</th><th>المعرّف</th></tr></thead><tbody>` +
      r.items.map(i => `<tr><td>${esc(i.title)}</td><td>${esc(i.year || "—")}</td><td class="mini">${esc(i.ident)}</td></tr>`).join("") +
      `</tbody></table>`;
  } catch (e) { $("#ingestOut").innerHTML = `<div class="mini" style="color:#ff6b6b">${esc(e.message)}</div>`; }
});
if (TOKEN) { show(true); refresh(); } else show(false);
