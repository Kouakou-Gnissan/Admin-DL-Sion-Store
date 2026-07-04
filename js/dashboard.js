"use strict";

// ── CONFIG SUPABASE ─────────────────────────────────────────────
const SUPA_URL = "https://yrdjnsteaoajypgzqrbs.supabase.co";
const SUPA_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlyZGpuc3RlYW9hanlwZ3pxcmJzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA1NzYwMDQsImV4cCI6MjA5NjE1MjAwNH0.CtraI2nEk7qPGYtHt7BOKFIrfTCU_NoXG7jP6_2lxZY";

if (typeof window.supabaseClient === "undefined") {
  window.supabaseClient = window.supabase.createClient(SUPA_URL, SUPA_KEY);
}
const sb = window.supabaseClient;

// ── AUTH ────────────────────────────────────────────────────────
let currentUser = null;
let currentUserRole = null;

async function checkAuth() {
  const { data: { session }, error } = await sb.auth.getSession();
  if (error || !session) { window.location.href = "login.html"; return false; }

  const { data: adminUser } = await sb
    .from("admin_users")
    .select("role, is_active")
    .eq("id", session.user.id)
    .maybeSingle();

  if (!adminUser || !adminUser.is_active) {
    window.location.href = "../index.html";
    return false;
  }

  currentUser = session.user;
  currentUserRole = adminUser.role;

  const email = session.user.email || "";
  const name = email.split("@")[0] || "Admin";

  const el = (id) => document.getElementById(id);
  if (el("userName")) el("userName").textContent = name;
  if (el("userRole")) el("userRole").textContent = currentUserRole;
  if (el("userAvatar")) el("userAvatar").textContent = name.charAt(0).toUpperCase();

  // Message de bienvenue selon l'heure
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
  const welcomeEl = el("welcomeMsg");
  if (welcomeEl) welcomeEl.textContent = `${greeting}, ${name} 👋`;

  return true;
}

// ── UTILITAIRES ─────────────────────────────────────────────────
function fmt(n) { return Number(n || 0).toLocaleString("fr-FR"); }
function escapeHtml(str) {
  if (!str) return "—";
  return String(str).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}
function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" });
}
function startOfDay(d) {
  const dt = new Date(d);
  dt.setHours(0,0,0,0);
  return dt.toISOString();
}
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0,0,0,0);
  return d.toISOString();
}

const STATUS_LABELS = {
  nouvelle:"Nouvelle", confirmee:"Confirmée",
  en_preparation:"En préparation", en_livraison:"En livraison",
  livree:"Livrée", annulee:"Annulée"
};
const STATUS_COLORS = {
  nouvelle:"#6366f1", confirmee:"#2980b9", en_preparation:"#f39c12",
  en_livraison:"#f97316", livree:"#27ae60", annulee:"#9ca3af"
};
const STATUS_DOT_CLASS = {
  nouvelle:"s-nouvelle", confirmee:"s-confirmee", en_preparation:"s-en_preparation",
  en_livraison:"s-en_livraison", livree:"s-livree", annulee:"s-annulee"
};

// ── DATE AFFICHÉE ────────────────────────────────────────────────
function setTopbarDate() {
  const el = document.getElementById("topbarDate");
  if (el) {
    el.textContent = new Date().toLocaleDateString("fr-FR", {
      weekday:"long", day:"numeric", month:"long", year:"numeric"
    });
  }
}

// ── MOBILE MENU ─────────────────────────────────────────────────
function toggleMobileMenu() {
  document.getElementById("sidebar")?.classList.toggle("open");
  document.getElementById("sidebarOverlay")?.classList.toggle("open");
}
function closeMobileMenu() {
  document.getElementById("sidebar")?.classList.remove("open");
  document.getElementById("sidebarOverlay")?.classList.remove("open");
}

// ── KPIs ─────────────────────────────────────────────────────────
async function loadKPIs() {
  const todayStart = startOfDay(new Date());
  const yesterdayStart = daysAgo(1);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

  try {
    // Commandes aujourd'hui
    const { data: ordersToday } = await sb
      .from("orders")
      .select("montant_total, status")
      .gte("created_at", todayStart)
      .neq("status", "annulee");

    // Commandes hier (pour trend)
    const { data: ordersYesterday } = await sb
      .from("orders")
      .select("montant_total")
      .gte("created_at", yesterdayStart)
      .lt("created_at", todayStart)
      .neq("status", "annulee");

    // Commandes ce mois
    const { data: ordersMonth } = await sb
      .from("orders")
      .select("montant_total")
      .gte("created_at", monthStart)
      .neq("status", "annulee");

    // Commandes en attente (nouvelle + confirmée)
    const { data: ordersPending, count: pendingCount } = await sb
      .from("orders")
      .select("id", { count: "exact" })
      .in("status", ["nouvelle", "confirmee"]);

    // Clients aujourd'hui
    const { data: clientsToday, count: clientsTodayCount } = await sb
      .from("customers")
      .select("id", { count: "exact" })
      .gte("created_at", todayStart);

    // Total clients
    const { count: clientsTotal } = await sb
      .from("customers")
      .select("id", { count: "exact" });

    // Calculs
    const caToday = (ordersToday || []).reduce((s, o) => s + Number(o.montant_total || 0), 0);
    const caYesterday = (ordersYesterday || []).reduce((s, o) => s + Number(o.montant_total || 0), 0);
    const caMonth = (ordersMonth || []).reduce((s, o) => s + Number(o.montant_total || 0), 0);
    const ordersCountToday = ordersToday?.length || 0;
    const ordersCountYesterday = ordersYesterday?.length || 0;
    const ordersCountMonth = ordersMonth?.length || 0;

    // Trends
    const caTrend = caYesterday > 0 ? Math.round(((caToday - caYesterday) / caYesterday) * 100) : null;
    const ordersTrend = ordersCountYesterday > 0 ? Math.round(((ordersCountToday - ordersCountYesterday) / ordersCountYesterday) * 100) : null;

    // Affichage CA
    const kpiCA = document.getElementById("kpiCA");
    if (kpiCA) kpiCA.innerHTML = `<span style="font-size:15px;font-weight:600;color:var(--text3)">F </span>${fmt(caToday)}`;
    setKpiSub("kpiCAMonth", `Ce mois : ${fmt(caMonth)} F CFA`);
    setTrend("trendCA", caTrend);

    // Affichage Commandes
    const kpiOrders = document.getElementById("kpiOrders");
    if (kpiOrders) kpiOrders.textContent = ordersCountToday;
    setKpiSub("kpiOrdersMonth", `Ce mois : ${ordersCountMonth} commande${ordersCountMonth !== 1 ? "s" : ""}`);
    setTrend("trendOrders", ordersTrend);

    // Affichage Clients
    const kpiClients = document.getElementById("kpiClients");
    if (kpiClients) kpiClients.textContent = clientsTodayCount || 0;
    setKpiSub("kpiClientsTotal", `Total clients : ${fmt(clientsTotal)}`);

    // Affichage Commandes en attente
    const kpiPending = document.getElementById("kpiPending");
    if (kpiPending) kpiPending.textContent = pendingCount || 0;
    const trendPending = document.getElementById("trendPending");
    if (trendPending) {
      if ((pendingCount || 0) > 0) {
        trendPending.textContent = "À traiter";
        trendPending.className = "kpi-trend down";
      } else {
        trendPending.textContent = "Tout traité";
        trendPending.className = "kpi-trend up";
      }
    }

  } catch (e) {
    console.error("loadKPIs:", e);
    toast("Erreur chargement KPIs", "error");
  }
}

function setKpiSub(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function setTrend(id, pct) {
  const el = document.getElementById(id);
  if (!el) return;
  if (pct === null) {
    el.textContent = "—";
    el.className = "kpi-trend neutral";
  } else if (pct > 0) {
    el.innerHTML = `<i class="ti ti-trending-up"></i> +${pct}%`;
    el.className = "kpi-trend up";
  } else if (pct < 0) {
    el.innerHTML = `<i class="ti ti-trending-down"></i> ${pct}%`;
    el.className = "kpi-trend down";
  } else {
    el.textContent = "= 0%";
    el.className = "kpi-trend neutral";
  }
}

// ── GRAPHIQUE CA (Canvas) ─────────────────────────────────────────
let currentPeriodDays = 7;
let caChartData = null;

async function loadCAChart(days = 7) {
  currentPeriodDays = days;
  const from = daysAgo(days - 1);

  try {
    const { data } = await sb
      .from("orders")
      .select("montant_total, created_at")
      .gte("created_at", from)
      .neq("status", "annulee")
      .order("created_at", { ascending: true });

    // Grouper par jour
    const dayMap = {};
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dayMap[key] = 0;
    }
    (data || []).forEach(o => {
      const key = o.created_at.slice(0, 10);
      if (dayMap[key] !== undefined) dayMap[key] += Number(o.montant_total || 0);
    });

    const labels = Object.keys(dayMap).map(k => {
      const d = new Date(k);
      return d.toLocaleDateString("fr-FR", { day:"numeric", month:"short" });
    });
    const values = Object.values(dayMap);

    caChartData = { labels, values };
    drawCAChart(labels, values);
  } catch (e) {
    console.error("loadCAChart:", e);
  }
}

function drawCAChart(labels, values) {
  const canvas = document.getElementById("chartCA");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.parentElement.offsetWidth - 40;
  const H = 200;
  canvas.width = W;
  canvas.height = H;

  const PAD = { top:20, right:16, bottom:36, left:60 };
  const chartW = W - PAD.left - PAD.right;
  const chartH = H - PAD.top - PAD.bottom;
  const maxVal = Math.max(...values, 1);
  const n = labels.length;

  ctx.clearRect(0, 0, W, H);

  // Grille horizontale
  const gridLines = 4;
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = "#e5e5e5";
  ctx.lineWidth = 1;
  for (let i = 0; i <= gridLines; i++) {
    const y = PAD.top + (chartH / gridLines) * i;
    ctx.beginPath();
    ctx.moveTo(PAD.left, y);
    ctx.lineTo(PAD.left + chartW, y);
    ctx.stroke();
    // Labels Y
    const valY = maxVal - (maxVal / gridLines) * i;
    ctx.setLineDash([]);
    ctx.fillStyle = "#9ca3af";
    ctx.font = "10px DM Sans, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(valY >= 1000 ? Math.round(valY/1000)+"k" : Math.round(valY), PAD.left - 6, y + 4);
    ctx.setLineDash([4, 4]);
  }
  ctx.setLineDash([]);

  if (n === 0 || values.every(v => v === 0)) {
    ctx.fillStyle = "#9ca3af";
    ctx.font = "13px DM Sans";
    ctx.textAlign = "center";
    ctx.fillText("Aucune donnée sur cette période", W/2, H/2);
    return;
  }

  const step = chartW / (n - 1 || 1);

  // Aire dégradée
  const grad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + chartH);
  grad.addColorStop(0, "rgba(192,57,43,0.18)");
  grad.addColorStop(1, "rgba(192,57,43,0.01)");
  ctx.beginPath();
  values.forEach((v, i) => {
    const x = PAD.left + i * step;
    const y = PAD.top + chartH - (v / maxVal) * chartH;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.lineTo(PAD.left + (n-1) * step, PAD.top + chartH);
  ctx.lineTo(PAD.left, PAD.top + chartH);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Ligne
  ctx.beginPath();
  ctx.strokeStyle = "#c0392b";
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  values.forEach((v, i) => {
    const x = PAD.left + i * step;
    const y = PAD.top + chartH - (v / maxVal) * chartH;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Points + tooltip zones
  values.forEach((v, i) => {
    const x = PAD.left + i * step;
    const y = PAD.top + chartH - (v / maxVal) * chartH;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#c0392b";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // Labels X
  ctx.fillStyle = "#9ca3af";
  ctx.font = "10px DM Sans, sans-serif";
  ctx.textAlign = "center";
  const maxLabels = Math.min(n, 8);
  const labelStep = Math.ceil(n / maxLabels);
  labels.forEach((l, i) => {
    if (i % labelStep === 0 || i === n - 1) {
      const x = PAD.left + i * step;
      ctx.fillText(l, x, H - 8);
    }
  });
}

function switchPeriod(days, btn) {
  document.querySelectorAll(".period-btn").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  loadCAChart(days);
}

// ── GRAPHIQUE DONUT (distribution statuts) ────────────────────────
async function loadDonutChart() {
  try {
    const { data } = await sb.from("orders").select("status");
    if (!data || !data.length) return;

    const counts = {};
    data.forEach(o => { counts[o.status] = (counts[o.status] || 0) + 1; });

    const total = data.length;
    const statuses = Object.keys(counts).filter(s => counts[s] > 0);
    const values = statuses.map(s => counts[s]);
    const colors = statuses.map(s => STATUS_COLORS[s] || "#9ca3af");
    const labels = statuses.map(s => STATUS_LABELS[s] || s);

    drawDonut(values, colors);
    renderDonutLegend(statuses, labels, values, colors, total);
  } catch (e) {
    console.error("loadDonutChart:", e);
  }
}

function drawDonut(values, colors) {
  const canvas = document.getElementById("chartDonut");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = 160, H = 160, cx = W/2, cy = H/2, R = 62, r = 38;
  canvas.width = W; canvas.height = H;
  ctx.clearRect(0, 0, W, H);

  const total = values.reduce((a, b) => a + b, 0);
  if (!total) return;

  let startAngle = -Math.PI / 2;
  values.forEach((v, i) => {
    const slice = (v / total) * 2 * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, startAngle, startAngle + slice);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    startAngle += slice;
  });

  // Trou central
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();

  // Total au centre
  ctx.fillStyle = "#1a1a2e";
  ctx.font = "bold 18px Outfit, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(total, cx, cy - 7);
  ctx.font = "10px DM Sans, sans-serif";
  ctx.fillStyle = "#9ca3af";
  ctx.fillText("commandes", cx, cy + 9);
}

function renderDonutLegend(statuses, labels, values, colors, total) {
  const el = document.getElementById("donutLegend");
  if (!el) return;
  el.innerHTML = statuses.map((s, i) => `
    <div class="donut-item">
      <div class="donut-dot" style="background:${colors[i]}"></div>
      <span class="donut-label">${labels[i]}</span>
      <span class="donut-count">${values[i]}</span>
      <span class="donut-pct">${Math.round((values[i]/total)*100)}%</span>
    </div>`).join("");
}

// ── DERNIÈRES COMMANDES ───────────────────────────────────────────
async function loadRecentOrders() {
  try {
    const { data } = await sb
      .from("orders")
      .select("id, numero_commande, montant_total, status, created_at, customers(nom, telephone)")
      .order("created_at", { ascending: false })
      .limit(8);

    const el = document.getElementById("recentOrdersList");
    if (!el) return;

    if (!data || !data.length) {
      el.innerHTML = `<div class="alert-empty"><i class="ti ti-shopping-cart-off"></i>Aucune commande pour le moment</div>`;
      return;
    }

    el.innerHTML = data.map(o => `
      <div class="order-row" onclick="window.location.href='commandes.html'">
        <div class="order-row-left">
          <div class="order-num">${escapeHtml(o.numero_commande)}</div>
          <div class="order-client">${escapeHtml(o.customers?.nom)} · ${escapeHtml(o.customers?.telephone)}</div>
        </div>
        <div class="order-amount">${fmt(o.montant_total)} F</div>
        <div class="status-dot ${STATUS_DOT_CLASS[o.status] || "s-annulee"}" title="${STATUS_LABELS[o.status] || o.status}"></div>
      </div>`).join("");
  } catch (e) {
    console.error("loadRecentOrders:", e);
  }
}

// ── ALERTES ───────────────────────────────────────────────────────
async function loadAlerts() {
  const alerts = [];

  try {
    // 1. Nouvelles commandes non traitées depuis + de 2h
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    const { data: staleOrders, count: staleCount } = await sb
      .from("orders")
      .select("id, numero_commande, created_at", { count: "exact" })
      .eq("status", "nouvelle")
      .lt("created_at", twoHoursAgo);

    if (staleCount > 0) {
      alerts.push({
        type: "danger",
        icon: "ti-bell-ringing",
        title: `${staleCount} commande${staleCount > 1 ? "s" : ""} nouvelle${staleCount > 1 ? "s" : ""} non traitée${staleCount > 1 ? "s" : ""}`,
        sub: "En attente depuis plus de 2 heures",
        time: "Urgent",
        link: "commandes.html"
      });
    }

    // 2. Commandes en livraison depuis + de 24h
    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count: lateDeliveries } = await sb
      .from("orders")
      .select("id", { count: "exact" })
      .eq("status", "en_livraison")
      .lt("created_at", dayAgo);

    if (lateDeliveries > 0) {
      alerts.push({
        type: "warn",
        icon: "ti-truck",
        title: `${lateDeliveries} livraison${lateDeliveries > 1 ? "s" : ""} en cours depuis + 24h`,
        sub: "Vérifier le statut de livraison",
        time: "À surveiller",
        link: "commandes.html"
      });
    }

    // 3. Produits avec stock faible (si la colonne statut_stock existe)
    try {
      const { data: lowStockProds, count: lowStockCount } = await sb
        .from("products")
        .select("id, nom", { count: "exact" })
        .eq("statut_stock", "low_stock")
        .eq("is_active", true)
        .limit(3);

      if (lowStockCount > 0) {
        const names = (lowStockProds || []).map(p => p.nom).slice(0, 2).join(", ");
        alerts.push({
          type: "warn",
          icon: "ti-package",
          title: `${lowStockCount} produit${lowStockCount > 1 ? "s" : ""} en stock limité`,
          sub: names + (lowStockCount > 2 ? "…" : ""),
          time: "Stock",
          link: "gestion-catalogue.html"
        });
      }

      // 4. Produits épuisés
      const { count: outOfStockCount } = await sb
        .from("products")
        .select("id", { count: "exact" })
        .eq("statut_stock", "out_of_stock")
        .eq("is_active", true);

      if (outOfStockCount > 0) {
        alerts.push({
          type: "danger",
          icon: "ti-circle-off",
          title: `${outOfStockCount} produit${outOfStockCount > 1 ? "s" : ""} épuisé${outOfStockCount > 1 ? "s" : ""}`,
          sub: "Toujours actifs en boutique — à désactiver ou réapprovisionner",
          time: "Stock",
          link: "gestion-catalogue.html"
        });
      }
    } catch (_) {
      // La colonne statut_stock n'existe pas encore, on ignore
    }

    // 5. Aucune alerte
    if (!alerts.length) {
      alerts.push({
        type: "info",
        icon: "ti-circle-check",
        title: "Tout est en ordre",
        sub: "Aucune alerte active pour le moment",
        time: "",
        link: null
      });
    }

    renderAlerts(alerts);

    // Badge
    const badgeEl = document.getElementById("alertBadge");
    const criticalCount = alerts.filter(a => a.type === "danger" || a.type === "warn").length;
    if (badgeEl) {
      badgeEl.textContent = criticalCount;
      badgeEl.style.background = criticalCount > 0 ? "var(--danger)" : "var(--success)";
    }

  } catch (e) {
    console.error("loadAlerts:", e);
  }
}

function renderAlerts(alerts) {
  const el = document.getElementById("alertsList");
  if (!el) return;
  el.innerHTML = alerts.map(a => `
    <div class="alert-row" ${a.link ? `onclick="window.location.href='${a.link}'" style="cursor:pointer"` : ""}>
      <div class="alert-icon ${a.type}"><i class="ti ${a.icon}"></i></div>
      <div class="alert-text">
        <div class="alert-title">${escapeHtml(a.title)}</div>
        <div class="alert-sub">${escapeHtml(a.sub)}</div>
      </div>
      ${a.time ? `<div class="alert-time">${escapeHtml(a.time)}</div>` : ""}
    </div>`).join("");
}

// ── TOAST ─────────────────────────────────────────────────────────
function toast(msg, type = "success") {
  const icons = { success:"ti-check", error:"ti-alert-circle", info:"ti-info-circle" };
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.innerHTML = `<i class="ti ${icons[type] || "ti-info-circle"}"></i> ${msg}`;
  const container = document.getElementById("toastContainer");
  if (container) {
    container.appendChild(el);
    setTimeout(() => el.classList.add("show"), 10);
    setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 300); }, 3500);
  }
}

// ── REFRESH ───────────────────────────────────────────────────────
async function refreshAll() {
  await Promise.all([
    loadKPIs(),
    loadCAChart(currentPeriodDays),
    loadDonutChart(),
    loadRecentOrders(),
    loadAlerts()
  ]);
  toast("Données actualisées", "success");
}

// ── REDIMENSIONNEMENT (recalcul canvas) ──────────────────────────
window.addEventListener("resize", () => {
  if (caChartData) drawCAChart(caChartData.labels, caChartData.values);
});

// ── INIT ──────────────────────────────────────────────────────────
async function init() {
  const ok = await checkAuth();
  if (!ok) return;

  setTopbarDate();

  // Chargements en parallèle
  await Promise.all([
    loadKPIs(),
    loadCAChart(7),
    loadDonutChart(),
    loadRecentOrders(),
    loadAlerts()
  ]);

  // Fermer sidebar sur clic nav (mobile)
  document.querySelectorAll(".nav-link").forEach(l => l.addEventListener("click", closeMobileMenu));
}

// ── EXPOSER GLOBALEMENT (pour les onclick dans le HTML) ──────────
window.toggleMobileMenu = toggleMobileMenu;
window.closeMobileMenu = closeMobileMenu;
window.switchPeriod = switchPeriod;
window.refreshAll = refreshAll;

init();