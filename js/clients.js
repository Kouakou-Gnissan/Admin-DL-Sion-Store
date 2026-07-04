"use strict";

// ── CONFIG SUPABASE ─────────────────────────────────────────────
const SUPA_URL = "https://yrdjnsteaoajypgzqrbs.supabase.co";
const SUPA_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlyZGpuc3RlYW9hanlwZ3pxcmJzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA1NzYwMDQsImV4cCI6MjA5NjE1MjAwNH0.CtraI2nEk7qPGYtHt7BOKFIrfTCU_NoXG7jP6_2lxZY";

if (typeof window.supabaseClient === "undefined") {
  window.supabaseClient = window.supabase.createClient(SUPA_URL, SUPA_KEY);
}
const sb = window.supabaseClient;

// ── AUTH ────────────────────────────────────────────────────────
let currentUser = null;
let currentUserRole = null;

async function checkAuth() {
  const {
    data: { session },
    error,
  } = await sb.auth.getSession();
  if (error || !session) {
    window.location.href = "login.html";
    return false;
  }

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

  return true;
}

// ── UTILITAIRES ─────────────────────────────────────────────────
function fmt(n) {
  return Number(n || 0).toLocaleString("fr-FR");
}

function escapeHtml(str) {
  if (!str) return "—";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

const STATUS_LABELS = {
  nouvelle: "Nouvelle",
  confirmee: "Confirmée",
  en_preparation: "En préparation",
  en_livraison: "En livraison",
  livree: "Livrée",
  annulee: "Annulée",
};

const STATUS_ICONS = {
  nouvelle: "ti-bell",
  confirmee: "ti-circle-check",
  en_preparation: "ti-package",
  en_livraison: "ti-truck",
  livree: "ti-circle-check-filled",
  annulee: "ti-ban",
};

// ── DATE AFFICHÉE ────────────────────────────────────────────────
function setTopbarDate() {
  const el = document.getElementById("topbarDate");
  if (el) {
    el.textContent = new Date().toLocaleDateString("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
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

// ── ÉTAT GLOBAL ─────────────────────────────────────────────────
let allClients = [];
let currentClientId = null;
let currentView = "table";

let clientPage = 1;
let clientTotalPages = 1;
let clientTotalCount = 0;
const CLIENTS_PER_PAGE = 15;

let searchTerm = "";
let sortField = "created_at_desc";
let isEditing = false;

// ── CHARGEMENT CLIENTS ──────────────────────────────────────────
async function loadClients() {
  const loadEl = document.getElementById("loadingClients");
  const loadCards = document.getElementById("loadingClientsCards");
  if (loadEl) loadEl.classList.add("show");
  if (loadCards) loadCards.classList.add("show");

  try {
    // Récupérer tous les clients avec leurs stats
    const { data: clients, error } = await sb
      .from("customers")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    // Récupérer les commandes pour chaque client
    const { data: orders } = await sb
      .from("orders")
      .select("customer_id, montant_total, status, created_at, numero_commande")
      .neq("status", "annulee");

    // Construire les stats par client
    const statsMap = {};
    (orders || []).forEach((o) => {
      if (!statsMap[o.customer_id]) {
        statsMap[o.customer_id] = {
          nbOrders: 0,
          totalCA: 0,
          lastOrder: null,
          lastOrderDate: null,
        };
      }
      statsMap[o.customer_id].nbOrders += 1;
      statsMap[o.customer_id].totalCA += Number(o.montant_total || 0);
      if (
        !statsMap[o.customer_id].lastOrderDate ||
        o.created_at > statsMap[o.customer_id].lastOrderDate
      ) {
        statsMap[o.customer_id].lastOrder = o;
        statsMap[o.customer_id].lastOrderDate = o.created_at;
      }
    });

    // Fusionner
    allClients = (clients || []).map((c) => ({
      ...c,
      nb_orders: statsMap[c.id]?.nbOrders || 0,
      total_ca: statsMap[c.id]?.totalCA || 0,
      last_order: statsMap[c.id]?.lastOrder || null,
      last_order_date: statsMap[c.id]?.lastOrderDate || null,
    }));

    // Appliquer le tri
    applySort();

    // Appliquer la recherche
    applySearch();

    clientTotalCount = allClients.length;
    clientTotalPages = Math.ceil(clientTotalCount / CLIENTS_PER_PAGE);

    renderClients();
    renderCards();
    updatePagination();
    updateCount();
    loadStats();
  } catch (e) {
    toast("Erreur chargement clients : " + e.message, "error");
  } finally {
    if (loadEl) loadEl.classList.remove("show");
    if (loadCards) loadCards.classList.remove("show");
  }
}

function applySort() {
  const sort = document.getElementById("filterSort")?.value || "created_at_desc";
  sortField = sort;

  const [field, order] = sort.split("_");

  allClients.sort((a, b) => {
    let valA, valB;
    if (field === "nom") {
      valA = (a.nom || "").toLowerCase();
      valB = (b.nom || "").toLowerCase();
    } else if (field === "ca") {
      valA = a.total_ca || 0;
      valB = b.total_ca || 0;
    } else if (field === "orders") {
      valA = a.nb_orders || 0;
      valB = b.nb_orders || 0;
    } else {
      valA = a.created_at || "";
      valB = b.created_at || "";
    }

    if (order === "asc") {
      return valA > valB ? 1 : valA < valB ? -1 : 0;
    } else {
      return valA < valB ? 1 : valA > valB ? -1 : 0;
    }
  });
}

function applySearch() {
  const search = document.getElementById("searchClients")?.value?.trim() || "";
  searchTerm = search.toLowerCase();

  if (!searchTerm) return;

  allClients = allClients.filter(
    (c) =>
      (c.nom || "").toLowerCase().includes(searchTerm) ||
      (c.telephone || "").includes(searchTerm) ||
      (c.email || "").toLowerCase().includes(searchTerm),
  );
}

// ── STATS ────────────────────────────────────────────────────────
async function loadStats() {
  try {
    const { count: totalClients } = await sb
      .from("customers")
      .select("id", { count: "exact" });

    const { data: orders } = await sb
      .from("orders")
      .select("montant_total")
      .neq("status", "annulee");

    const totalOrders = orders?.length || 0;
    const totalCA = (orders || []).reduce((s, o) => s + Number(o.montant_total || 0), 0);

    const thirtyDaysAgo = daysAgo(30);
    const { count: newClients } = await sb
      .from("customers")
      .select("id", { count: "exact" })
      .gte("created_at", thirtyDaysAgo);

    document.getElementById("statTotalClients").textContent = totalClients || 0;
    document.getElementById("statTotalOrders").textContent = totalOrders;
    document.getElementById("statTotalCA").textContent = fmt(totalCA) ;
    document.getElementById("statNewClients").textContent = newClients || 0;
  } catch (e) {
    console.error("loadStats:", e);
  }
}

// ── RENDU TABLEAU ───────────────────────────────────────────────
function renderClients() {
  const tbody = document.getElementById("clientsBody");
  if (!tbody) return;

  const start = (clientPage - 1) * CLIENTS_PER_PAGE;
  const pageClients = allClients.slice(start, start + CLIENTS_PER_PAGE);

  if (!pageClients.length) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><i class="ti ti-users-off"></i><p>Aucun client trouvé</p></div></td></tr>`;
    return;
  }

  tbody.innerHTML = pageClients
    .map((c) => {
      const initial = (c.nom || "C").charAt(0).toUpperCase();
      const lastOrderDate = c.last_order_date ? fmtDate(c.last_order_date) : "—";

      return `<tr onclick="openClientProfile('${c.id}')">
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:32px;height:32px;border-radius:50%;background:var(--primary);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;font-family:var(--font-head);flex-shrink:0;">${initial}</div>
            <div class="td-client">${escapeHtml(c.nom)}</div>
          </div>
        </td>
        <td class="td-phone">${escapeHtml(c.telephone)}</td>
        <td class="td-email">${escapeHtml(c.email || "—")}</td>
        <td style="font-size:12px;color:var(--text3);">${escapeHtml(c.adresse || "—")}</td>
        <td class="td-orders">${c.nb_orders || 0}</td>
        <td class="td-ca">${fmt(c.total_ca)} F</td>
        <td class="td-last">${lastOrderDate}</td>
        <td class="td-actions">
          <button class="btn-icon btn-view" onclick="event.stopPropagation();openClientProfile('${c.id}')" title="Voir profil"><i class="ti ti-eye"></i></button>
          ${c.telephone ? `<button class="btn-icon btn-wa" onclick="event.stopPropagation();contactWhatsAppDirect('${c.telephone}','${escapeHtml(c.nom)}')" title="WhatsApp"><i class="ti ti-brand-whatsapp"></i></button>` : ""}
        </td>
      </tr>`;
    })
    .join("");
}

// ── RENDU CARTES ────────────────────────────────────────────────
function renderCards() {
  const grid = document.getElementById("clientsGrid");
  if (!grid) return;

  const start = (clientPage - 1) * CLIENTS_PER_PAGE;
  const pageClients = allClients.slice(start, start + CLIENTS_PER_PAGE);

  if (!pageClients.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <i class="ti ti-users-off"></i>
        <p>Aucun client trouvé</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = pageClients
    .map((c) => {
      const initial = (c.nom || "C").charAt(0).toUpperCase();

      return `
        <div class="client-card" onclick="openClientProfile('${c.id}')">
          <div class="client-card-header">
            <div class="client-card-avatar">${initial}</div>
            <div>
              <div class="client-card-name">${escapeHtml(c.nom)}</div>
              <div class="client-card-phone"><i class="ti ti-phone"></i> ${escapeHtml(c.telephone)}</div>
            </div>
          </div>
          <div style="font-size:12px;color:var(--text3);margin-bottom:8px;">
            ${c.email ? `<i class="ti ti-mail"></i> ${escapeHtml(c.email)}` : ""}
            ${c.adresse ? ` · <i class="ti ti-map-pin"></i> ${escapeHtml(c.adresse)}` : ""}
          </div>
          <div class="client-card-body">
            <div class="client-card-stats">
              <div class="client-card-stat">
                <div class="client-card-stat-num">${c.nb_orders || 0}</div>
                <div class="client-card-stat-label">Commandes</div>
              </div>
              <div class="client-card-stat">
                <div class="client-card-stat-num">${fmt(c.total_ca)}</div>
                <div class="client-card-stat-label">CA</div>
              </div>
            </div>
            <div style="display:flex;gap:4px;">
              <button class="btn-icon btn-view" onclick="event.stopPropagation();openClientProfile('${c.id}')" title="Voir profil"><i class="ti ti-eye"></i></button>
              ${c.telephone ? `<button class="btn-icon btn-wa" onclick="event.stopPropagation();contactWhatsAppDirect('${c.telephone}','${escapeHtml(c.nom)}')" title="WhatsApp"><i class="ti ti-brand-whatsapp"></i></button>` : ""}
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

// ── PAGINATION ──────────────────────────────────────────────────
function updatePagination() {
  const info = document.getElementById("pageInfoClients");
  const container = document.getElementById("pageBtnsClients");
  if (!info || !container) return;

  const start = (clientPage - 1) * CLIENTS_PER_PAGE;
  const end = Math.min(start + CLIENTS_PER_PAGE, clientTotalCount);
  info.textContent = `${start + 1}–${end} sur ${clientTotalCount}`;

  if (clientTotalPages <= 1) {
    container.innerHTML = "";
    return;
  }

  let html = `<button class="page-btn" onclick="goPage(${clientPage - 1})" ${clientPage === 1 ? "disabled" : ""}><i class="ti ti-chevron-left"></i></button>`;

  const startP = Math.max(1, clientPage - 2);
  const endP = Math.min(clientTotalPages, startP + 4);

  for (let i = startP; i <= endP; i++) {
    html += `<button class="page-btn ${i === clientPage ? "active" : ""}" onclick="goPage(${i})">${i}</button>`;
  }

  html += `<button class="page-btn" onclick="goPage(${clientPage + 1})" ${clientPage === clientTotalPages ? "disabled" : ""}><i class="ti ti-chevron-right"></i></button>`;
  container.innerHTML = html;

  // Même pagination pour les cartes
  const infoCards = document.getElementById("pageInfoClientsCards");
  const containerCards = document.getElementById("pageBtnsClientsCards");
  if (infoCards) infoCards.textContent = info.textContent;
  if (containerCards) containerCards.innerHTML = container.innerHTML;
}

function goPage(p) {
  if (p < 1 || p > clientTotalPages) return;
  clientPage = p;
  renderClients();
  renderCards();
  updatePagination();
}

function updateCount() {
  const el = document.getElementById("countClients");
  if (el) el.textContent = `${clientTotalCount} client${clientTotalCount > 1 ? "s" : ""}`;
}

// ── FILTRES ─────────────────────────────────────────────────────
function filterClients() {
  clientPage = 1;
  loadClients();
}

// ── VUE ─────────────────────────────────────────────────────────
function setView(view) {
  currentView = view;

  const tableBtn = document.getElementById("viewTableBtn");
  const cardsBtn = document.getElementById("viewCardsBtn");
  const tableView = document.getElementById("tableView");
  const cardsView = document.getElementById("cardsView");

  if (tableBtn) tableBtn.classList.toggle("active", view === "table");
  if (cardsBtn) cardsBtn.classList.toggle("active", view === "cards");

  if (tableView) tableView.classList.toggle("hidden", view !== "table");
  if (cardsView) cardsView.classList.toggle("hidden", view !== "cards");

  if (view === "cards") renderCards();
  if (view === "table") renderClients();

  updatePagination();
}

// ── PROFIL CLIENT ──────────────────────────────────────────────
async function openClientProfile(id) {
  currentClientId = id;
  isEditing = false;

  try {
    const { data: client, error } = await sb
      .from("customers")
      .select("*")
      .eq("id", id)
      .single();

    if (error) throw error;

    const { data: orders } = await sb
      .from("orders")
      .select("id, numero_commande, montant_total, status, created_at")
      .eq("customer_id", id)
      .neq("status", "annulee")
      .order("created_at", { ascending: false });

    const totalCA = (orders || []).reduce((s, o) => s + Number(o.montant_total || 0), 0);
    const avgOrder = orders?.length > 0 ? totalCA / orders.length : 0;
    const lastOrder = orders?.[0] || null;

    // Remplir le profil
    const initial = (client.nom || "C").charAt(0).toUpperCase();
    document.getElementById("modalClientTitle").textContent = `Profil de ${client.nom}`;
    document.getElementById("clientAvatarLarge").textContent = initial;
    document.getElementById("clientNameLarge").textContent = client.nom || "—";
    document.getElementById("clientPhone").textContent = client.telephone || "—";
    document.getElementById("clientEmail").textContent = client.email || "—";
    document.getElementById("clientAddress").textContent = client.adresse || "—";
    document.getElementById("clientCreatedAt").textContent = fmtDate(client.created_at);
    document.getElementById("clientOrderCount").textContent = orders?.length || 0;
    document.getElementById("clientTotalCA").textContent = fmt(totalCA);

    // Stats mini
    document.getElementById("statMiniOrders").textContent = orders?.length || 0;
    document.getElementById("statMiniCA").textContent = fmt(totalCA) + " F";
    document.getElementById("statMiniAvg").textContent = fmt(avgOrder) + " F";
    document.getElementById("statMiniLast").textContent = lastOrder ? fmtDate(lastOrder.created_at) : "—";

    // Bouton WhatsApp
    const waBtn = document.getElementById("btnWaClient");
    if (waBtn && client.telephone) {
      const phone = client.telephone.replace(/\s/g, "").replace(/^\+/, "");
      const msg = encodeURIComponent(
        `Bonjour ${client.nom}, je vous contacte depuis l'administration de DL Sion Store. Comment puis-je vous aider ?`
      );
      waBtn.href = `https://wa.me/${phone}?text=${msg}`;
      waBtn.style.display = "flex";
    } else if (waBtn) {
      waBtn.style.display = "none";
    }

    // Historique des commandes
    const ordersList = document.getElementById("clientOrdersList");
    if (orders && orders.length) {
      ordersList.innerHTML = orders
        .map((o) => {
          const badge = statusBadge(o.status);
          return `
            <div class="client-order-item" onclick="window.location.href='commandes.html'">
              <div class="client-order-left">
                <div class="client-order-num">${escapeHtml(o.numero_commande)}</div>
                <div class="client-order-date">${fmtDateTime(o.created_at)}</div>
                ${badge}
              </div>
              <div class="client-order-amount">${fmt(o.montant_total)} F</div>
            </div>
          `;
        })
        .join("");
    } else {
      ordersList.innerHTML = `
        <div style="padding:20px;text-align:center;color:var(--text3);">
          <i class="ti ti-shopping-cart-off" style="font-size:24px;display:block;margin-bottom:8px;"></i>
          Aucune commande pour ce client
        </div>
      `;
    }

    // Cacher le formulaire d'édition
    document.getElementById("clientEditForm").style.display = "none";
    document.getElementById("clientProfileHeader").style.display = "flex";

    // Pré-remplir le formulaire d'édition
    document.getElementById("editClientNom").value = client.nom || "";
    document.getElementById("editClientPhone").value = client.telephone || "";
    document.getElementById("editClientEmail").value = client.email || "";
    document.getElementById("editClientAddress").value = client.adresse || "";

    openModal("modalClient");
  } catch (e) {
    toast("Erreur chargement client : " + e.message, "error");
  }
}

function statusBadge(status) {
  const label = STATUS_LABELS[status] || status;
  const icon = STATUS_ICONS[status] || "ti-circle";
  return `<span class="status-badge s-${status}"><i class="ti ${icon}"></i> ${label}</span>`;
}

// ── ÉDITION CLIENT ──────────────────────────────────────────────
function editClient() {
  isEditing = true;
  document.getElementById("clientProfileHeader").style.display = "none";
  document.getElementById("clientEditForm").style.display = "block";
}

function cancelEditClient() {
  isEditing = false;
  document.getElementById("clientEditForm").style.display = "none";
  document.getElementById("clientProfileHeader").style.display = "flex";
}

async function saveClient() {
  if (!currentClientId) return;

  const nom = document.getElementById("editClientNom").value.trim();
  const telephone = document.getElementById("editClientPhone").value.trim();
  const email = document.getElementById("editClientEmail").value.trim();
  const adresse = document.getElementById("editClientAddress").value.trim();

  if (!nom || !telephone) {
    toast("Le nom et le téléphone sont obligatoires", "error");
    return;
  }

  const btn = document.querySelector("#clientEditForm .btn-primary");
  if (btn) {
    btn.disabled = true;
    btn.innerHTML =
      '<i class="ti ti-loader-2" style="animation:spin .8s linear infinite"></i> Enregistrement…';
  }

  try {
    const { error } = await sb
      .from("customers")
      .update({
        nom,
        telephone,
        email: email || null,
        adresse: adresse || null,
      })
      .eq("id", currentClientId);

    if (error) throw error;

    toast("Client mis à jour ✓", "success");
    cancelEditClient();
    await loadClients();
    // Recharger le profil
    await openClientProfile(currentClientId);
  } catch (e) {
    toast("Erreur : " + e.message, "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="ti ti-device-floppy"></i> Enregistrer';
    }
  }
}

// ── CONTACT WHATSAPP ────────────────────────────────────────────
function contactWhatsApp() {
  const waBtn = document.getElementById("btnWaClient");
  if (waBtn && waBtn.href) {
    window.open(waBtn.href, "_blank");
  }
}

function contactWhatsAppDirect(phone, name) {
  if (!phone) return;
  const cleanPhone = phone.replace(/\s/g, "").replace(/^\+/, "");
  const msg = encodeURIComponent(
    `Bonjour ${name || "client"}, je vous contacte depuis l'administration de DL Sion Store.`
  );
  window.open(`https://wa.me/${cleanPhone}?text=${msg}`, "_blank");
}

// ── EXPORT CSV ──────────────────────────────────────────────────
async function exportCSV() {
  try {
    toast("Génération du CSV…", "info");

    const headers = ["Nom", "Téléphone", "Email", "Adresse", "Commandes", "CA total", "Dernière commande", "Inscrit le"];
    const rows = allClients.map((c) => [
      c.nom || "",
      c.telephone || "",
      c.email || "",
      c.adresse || "",
      c.nb_orders || 0,
      c.total_ca || 0,
      c.last_order_date ? fmtDate(c.last_order_date) : "",
      fmtDate(c.created_at),
    ]);

    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clients_dlsion_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Export CSV téléchargé ✓", "success");
  } catch (e) {
    toast("Erreur export : " + e.message, "error");
  }
}

// ── REFRESH ─────────────────────────────────────────────────────
async function refreshAll() {
  await loadClients();
  toast("Données actualisées", "success");
}

// ── TOAST ────────────────────────────────────────────────────────
function toast(msg, type = "success") {
  const icons = {
    success: "ti-check",
    error: "ti-alert-circle",
    info: "ti-info-circle",
  };
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.innerHTML = `<i class="ti ${icons[type] || "ti-info-circle"}"></i> ${msg}`;
  const container = document.getElementById("toastContainer");
  if (container) {
    container.appendChild(el);
    setTimeout(() => el.classList.add("show"), 10);
    setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => el.remove(), 300);
    }, 3500);
  }
}

// ── MODALES ─────────────────────────────────────────────────────
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add("open");
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove("open");
}

// ── INIT ────────────────────────────────────────────────────────
async function init() {
  const ok = await checkAuth();
  if (!ok) return;

  setTopbarDate();

  if (window.innerWidth <= 768) {
    setView("cards");
  } else {
    setView("table");
  }

  await loadClients();

  document.querySelectorAll(".nav-link").forEach((l) =>
    l.addEventListener("click", closeMobileMenu)
  );

  document.getElementById("modalClient")?.addEventListener("click", (e) => {
    if (e.target === document.getElementById("modalClient")) closeModal("modalClient");
  });
}

// ── EXPOSER GLOBALEMENT ────────────────────────────────────────
window.toggleMobileMenu = toggleMobileMenu;
window.closeMobileMenu = closeMobileMenu;
window.filterClients = filterClients;
window.goPage = goPage;
window.setView = setView;
window.openClientProfile = openClientProfile;
window.editClient = editClient;
window.cancelEditClient = cancelEditClient;
window.saveClient = saveClient;
window.contactWhatsApp = contactWhatsApp;
window.contactWhatsAppDirect = contactWhatsAppDirect;
window.exportCSV = exportCSV;
window.refreshAll = refreshAll;
window.closeModal = closeModal;

init();