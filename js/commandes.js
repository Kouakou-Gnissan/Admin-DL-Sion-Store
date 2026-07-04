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

  if (
    !adminUser ||
    !adminUser.is_active ||
    !["admin", "commercial", "patron", "livreur"].includes(adminUser.role)
  ) {
    window.location.href = "../index.html";
    return false;
  }

  currentUser = session.user;
  currentUserRole = adminUser.role;

  const el = (id) => document.getElementById(id);
  if (el("userName"))
    el("userName").textContent = session.user.email?.split("@")[0] || "Admin";
  if (el("userRole")) el("userRole").textContent = currentUserRole;
  if (el("userAvatar"))
    el("userAvatar").textContent = (
      session.user.email?.charAt(0) || "A"
    ).toUpperCase();

  return true;
}

// ── ÉTAT GLOBAL ─────────────────────────────────────────────────
let allOrders = [];
let currentOrderId = null;
let pendingDeleteOrder = null;

let orderPage = 1;
let orderTotalPages = 1;
let orderTotalCount = 0;
const ORDERS_PER_PAGE = 15;

let searchTerm = "";
let filterStatus = "";
let filterPeriod = "";
let currentView = "table";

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
    hour: "2-digit",
    minute: "2-digit",
  });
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

// ── CHARGEMENT COMMANDES ────────────────────────────────────────
async function loadOrders() {
  const loadEl = document.getElementById("loadingOrders");
  if (loadEl) loadEl.classList.add("show");
  const loadElCards = document.getElementById("loadingOrdersCards");
  if (loadElCards) loadElCards.classList.add("show");

  try {
    let query = sb.from("orders").select(
      `id, numero_commande, montant_total, status, commentaire, created_at,
       customers!inner(nom, telephone, email, adresse)`,
      { count: "exact" },
    );

    if (searchTerm) {
      query = query.or(
        `numero_commande.ilike.%${searchTerm}%,customers.nom.ilike.%${searchTerm}%,customers.telephone.ilike.%${searchTerm}%`,
      );
    }

    if (filterStatus) query = query.eq("status", filterStatus);

    if (filterPeriod) {
      const now = new Date();
      let from;
      if (filterPeriod === "today") {
        from = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
        ).toISOString();
      } else if (filterPeriod === "week") {
        const d = new Date(now);
        d.setDate(d.getDate() - 7);
        from = d.toISOString();
      } else if (filterPeriod === "month") {
        const d = new Date(now);
        d.setDate(d.getDate() - 30);
        from = d.toISOString();
      }
      if (from) query = query.gte("created_at", from);
    }

    const from = (orderPage - 1) * ORDERS_PER_PAGE;
    const to = from + ORDERS_PER_PAGE - 1;

    const { data, error, count } = await query
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) throw error;

    allOrders = data || [];
    orderTotalCount = count || 0;
    orderTotalPages = Math.ceil(orderTotalCount / ORDERS_PER_PAGE);

    renderOrders();
    renderCards();
    updatePagination();
    updateCount();
  } catch (e) {
    toast("Erreur chargement commandes : " + e.message, "error");
  } finally {
    if (loadEl) loadEl.classList.remove("show");
    if (loadElCards) loadElCards.classList.remove("show");
  }
}

// ── STATS PAR STATUT ───────────────────────────────────────────
async function loadStats() {
  try {
    const { data } = await sb.from("orders").select("status");

    const counts = {};
    (data || []).forEach((o) => {
      counts[o.status] = (counts[o.status] || 0) + 1;
    });

    [
      "nouvelle",
      "confirmee",
      "en_preparation",
      "en_livraison",
      "livree",
    ].forEach((s) => {
      const el = document.getElementById(`stat-${s}`);
      if (el) el.textContent = counts[s] || 0;
    });
  } catch (e) {
    console.error("loadStats:", e);
  }
}

// ── RENDU TABLEAU ───────────────────────────────────────────────
function renderOrders() {
  const tbody = document.getElementById("ordersBody");
  if (!tbody) return;

  if (!allOrders.length) {
    tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><i class="ti ti-shopping-cart-off"></i><p>Aucune commande trouvée</p></div></td></tr>`;
    return;
  }

  tbody.innerHTML = allOrders
    .map((o) => {
      const client = o.customers;
      const badge = statusBadge(o.status);
      return `<tr onclick="openOrderDetail('${o.id}')">
        <td><div class="td-cmd">${escapeHtml(o.numero_commande)}</div></td>
        <td>
          <div class="td-client">${escapeHtml(client?.nom)}</div>
          <div class="td-phone">${escapeHtml(client?.telephone)}</div>
        </td>
        <td><div class="td-montant">${fmt(o.montant_total)} F</div></td>
        <td>${badge}</td>
        <td><div class="td-date">${fmtDate(o.created_at)}</div></td>
        <td class="td-actions">
          <button class="btn-icon btn-view" onclick="event.stopPropagation();openOrderDetail('${o.id}')" title="Voir"><i class="ti ti-eye"></i></button>
          <button class="btn-icon btn-delete-icon" onclick="event.stopPropagation();confirmDeleteOrder('${o.id}','${escapeHtml(o.numero_commande)}')" title="Supprimer"><i class="ti ti-trash"></i></button>
        </td>
      </tr>`;
    })
    .join("");
}

function statusBadge(status) {
  const label = STATUS_LABELS[status] || status;
  const icon = STATUS_ICONS[status] || "ti-circle";
  return `<span class="status-badge s-${status}"><i class="ti ${icon}"></i> ${label}</span>`;
}

function updateCount() {
  const el = document.getElementById("countOrders");
  if (el)
    el.textContent = `${orderTotalCount} commande${orderTotalCount > 1 ? "s" : ""}`;
}

// ── RENDU CARTES ────────────────────────────────────────────────
function renderCards() {
  const grid = document.getElementById("ordersGrid");
  if (!grid) return;

  const existingLoading = grid.querySelector(".loading-overlay");
  if (existingLoading) existingLoading.remove();

  if (!allOrders.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <i class="ti ti-shopping-cart-off"></i>
        <p>Aucune commande trouvée</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = allOrders
    .map((o) => {
      const client = o.customers;
      const badge = statusBadge(o.status);
      return `
        <div class="order-card" onclick="openOrderDetail('${o.id}')">
          <div class="order-card-header">
            <div class="order-card-cmd">${escapeHtml(o.numero_commande)}</div>
            ${badge}
          </div>
          <div class="order-card-client">${escapeHtml(client?.nom)}</div>
          <div class="order-card-phone"><i class="ti ti-phone"></i> ${escapeHtml(client?.telephone)}</div>
          <div class="order-card-body">
            <div class="order-card-montant">${fmt(o.montant_total)} F</div>
            <div class="order-card-actions">
              <button class="btn-icon btn-view" onclick="event.stopPropagation();openOrderDetail('${o.id}')" title="Voir"><i class="ti ti-eye"></i></button>
              <button class="btn-icon btn-delete-icon" onclick="event.stopPropagation();confirmDeleteOrder('${o.id}','${escapeHtml(o.numero_commande)}')" title="Supprimer"><i class="ti ti-trash"></i></button>
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

// ── PAGINATION ──────────────────────────────────────────────────
function updatePagination() {
  const info = document.getElementById("pageInfoOrders");
  const container = document.getElementById("pageBtnsOrders");
  if (!info || !container) return;

  const start = (orderPage - 1) * ORDERS_PER_PAGE;
  const end = Math.min(start + ORDERS_PER_PAGE, orderTotalCount);
  info.textContent = `${start + 1}–${end} sur ${orderTotalCount}`;

  if (orderTotalPages <= 1) {
    container.innerHTML = "";
    return;
  }

  let html = `<button class="page-btn" onclick="goPage(${orderPage - 1})" ${orderPage === 1 ? "disabled" : ""}><i class="ti ti-chevron-left"></i></button>`;

  const startP = Math.max(1, orderPage - 2);
  const endP = Math.min(orderTotalPages, startP + 4);

  for (let i = startP; i <= endP; i++) {
    html += `<button class="page-btn ${i === orderPage ? "active" : ""}" onclick="goPage(${i})">${i}</button>`;
  }

  html += `<button class="page-btn" onclick="goPage(${orderPage + 1})" ${orderPage === orderTotalPages ? "disabled" : ""}><i class="ti ti-chevron-right"></i></button>`;
  container.innerHTML = html;

  // Même pagination pour les cartes
  const infoCards = document.getElementById("pageInfoOrdersCards");
  const containerCards = document.getElementById("pageBtnsOrdersCards");
  if (infoCards) infoCards.textContent = info.textContent;
  if (containerCards) containerCards.innerHTML = container.innerHTML;
}

function goPage(p) {
  if (p < 1 || p > orderTotalPages) return;
  orderPage = p;
  loadOrders();
}

// ── FILTRES ─────────────────────────────────────────────────────
function filterOrders() {
  searchTerm = document.getElementById("searchOrders")?.value || "";
  filterStatus = document.getElementById("filterStatus")?.value || "";
  filterPeriod = document.getElementById("filterPeriod")?.value || "";
  orderPage = 1;
  loadOrders();
}

// ── VUE ─────────────────────────────────────────────────────────
function setView(view) {
  currentView = view;

  const tableBtn = document.getElementById("viewTableBtn");
  const cardsBtn = document.getElementById("viewCardsBtn");
  const tableView = document.getElementById("tableView");
  const cardsView = document.getElementById("cardsView");

  if (tableBtn) {
    tableBtn.classList.toggle("active", view === "table");
  }
  if (cardsBtn) {
    cardsBtn.classList.toggle("active", view === "cards");
  }

  // Utiliser des classes pour contrôler l'affichage
  if (tableView) {
    tableView.classList.toggle("hidden", view !== "table");
  }
  if (cardsView) {
    cardsView.classList.toggle("hidden", view !== "cards");
  }

  // Forcer le rechargement des vues
  if (view === "cards" && allOrders.length > 0) {
    renderCards();
  }
  if (view === "table" && allOrders.length > 0) {
    renderOrders();
  }

  updatePagination();
}

// ── CONFIRMATION SUPPRESSION ────────────────────────────────────
function confirmDeleteOrder(id, numero) {
  pendingDeleteOrder = { id, numero };
  document.getElementById("confirmTitle").textContent =
    `Supprimer la commande ${numero} ?`;
  document.getElementById("confirmDesc").textContent =
    "Cette action est irréversible. Toutes les données de cette commande seront supprimées.";
  document.getElementById("confirmWarning").style.display = "flex";
  document.getElementById("confirmWarningText").textContent =
    "La commande et toutes ses lignes associées seront définitivement supprimées.";
  document.getElementById("btnConfirmDelete").onclick = executeDeleteOrder;
  document.getElementById("modalConfirm").classList.add("open");
}

async function executeDeleteOrder() {
  if (!pendingDeleteOrder) return;
  const { id } = pendingDeleteOrder;
  const btn = document.getElementById("btnConfirmDelete");
  if (btn) {
    btn.disabled = true;
    btn.innerHTML =
      '<i class="ti ti-loader-2" style="animation:spin .8s linear infinite"></i> Suppression…';
  }

  try {
    // Supprimer l'historique des statuts
    await sb.from("order_status_history").delete().eq("order_id", id);
    // Supprimer les articles de la commande
    await sb.from("order_items").delete().eq("order_id", id);
    // Supprimer la commande
    await sb.from("orders").delete().eq("id", id);

    toast("Commande supprimée ✓", "success");
    document.getElementById("modalConfirm").classList.remove("open");
    pendingDeleteOrder = null;
    await loadOrders();
    await loadStats();
  } catch (e) {
    toast("Erreur suppression : " + e.message, "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="ti ti-trash"></i> Supprimer';
    }
  }
}

// ── DÉTAIL COMMANDE (MODAL) ─────────────────────────────────────
async function openOrderDetail(id) {
  currentOrderId = id;

  try {
    const { data: order, error } = await sb
      .from("orders")
      .select(`*, customers(nom, telephone, email, adresse)`)
      .eq("id", id)
      .single();
    if (error) throw error;

    const { data: items } = await sb
      .from("order_items")
      .select("product_name, unit_price, quantity, subtotal")
      .eq("order_id", id)
      .order("created_at", { ascending: true });

    const { data: history } = await sb
      .from("order_status_history")
      .select("ancien_statut, nouveau_statut, changed_at, changed_by")
      .eq("order_id", id)
      .order("changed_at", { ascending: true });

    document.getElementById("modalOrderTitle").textContent =
      order.numero_commande;
    document.getElementById("dNom").textContent = order.customers?.nom || "—";
    document.getElementById("dPhone").textContent =
      order.customers?.telephone || "—";
    document.getElementById("dEmail").textContent =
      order.customers?.email || "—";
    document.getElementById("dAddress").textContent =
      order.customers?.adresse || "—";
    document.getElementById("dComment").textContent = order.commentaire || "—";
    document.getElementById("dDate").textContent = fmtDate(order.created_at);
    document.getElementById("dTotal").innerHTML =
      `${fmt(order.montant_total)} <span>F CFA</span>`;

    const itemsEl = document.getElementById("dItems");
    if (items && items.length) {
      itemsEl.innerHTML = items
        .map(
          (it) => `
            <div class="order-item-row">
              <div class="order-item-name">${escapeHtml(it.product_name)}</div>
              <span class="order-item-qty">×${it.quantity}</span>
              <div class="order-item-price">${fmt(it.subtotal)} F</div>
            </div>`,
        )
        .join("");
    } else {
      itemsEl.innerHTML = `<p style="color:var(--text3);font-size:13px">Aucun article trouvé.</p>`;
    }

    const histEl = document.getElementById("dHistory");
    if (history && history.length) {
      histEl.innerHTML = history
        .map((h) => {
          const icon = STATUS_ICONS[h.nouveau_statut] || "ti-point";
          const color = getStatusColor(h.nouveau_statut);
          return `
            <div class="history-item">
              <div class="history-dot" style="background:${color}15;border-color:${color}">
                <i class="ti ${icon}" style="color:${color}"></i>
              </div>
              <div class="history-content">
                <div class="history-status">${h.ancien_statut ? `${STATUS_LABELS[h.ancien_statut] || h.ancien_statut} → ` : ""}${STATUS_LABELS[h.nouveau_statut] || h.nouveau_statut}</div>
                <div class="history-date">${fmtDate(h.changed_at)}</div>
              </div>
            </div>`;
        })
        .join("");
    } else {
      histEl.innerHTML = `<p style="color:var(--text3);font-size:13px">Aucun historique.</p>`;
    }

    const sel = document.getElementById("newStatusSelect");
    if (sel) sel.value = order.status;

    if (currentUserRole === "livreur") {
      sel.innerHTML = `
            <option value="en_livraison">En livraison</option>
            <option value="livree">Livrée</option>`;
      sel.value = order.status === "livree" ? "livree" : "en_livraison";
    }

    const waBtn = document.getElementById("btnWaClient");
    if (waBtn && order.customers?.telephone) {
      const phone = order.customers.telephone
        .replace(/\s/g, "")
        .replace(/^\+/, "");
      const msg = encodeURIComponent(
        `Bonjour ${order.customers.nom}, votre commande ${order.numero_commande} est en cours de traitement. Merci de votre confiance !`,
      );
      waBtn.href = `https://wa.me/${phone}?text=${msg}`;
    }

    document.getElementById("modalOrder").classList.add("open");
  } catch (e) {
    toast("Erreur chargement commande : " + e.message, "error");
  }
}

function getStatusColor(status) {
  const colors = {
    nouvelle: "#6366f1",
    confirmee: "#2980b9",
    en_preparation: "#f39c12",
    en_livraison: "#f97316",
    livree: "#27ae60",
    annulee: "#888",
  };
  return colors[status] || "#888";
}

function closeModal() {
  document.getElementById("modalOrder").classList.remove("open");
  currentOrderId = null;
}

// ── CHANGEMENT DE STATUT ────────────────────────────────────────
async function updateOrderStatus() {
  if (!currentOrderId) return;

  const newStatus = document.getElementById("newStatusSelect")?.value;
  if (!newStatus) return;

  const btn = document.getElementById("btnUpdateStatus");
  if (btn) {
    btn.disabled = true;
    btn.innerHTML =
      '<i class="ti ti-loader-2" style="animation:spin .8s linear infinite"></i> Mise à jour…';
  }

  try {
    const { data: current } = await sb
      .from("orders")
      .select("status")
      .eq("id", currentOrderId)
      .single();

    if (current.status === newStatus) {
      toast("Le statut est déjà " + STATUS_LABELS[newStatus], "info");
      return;
    }

    const { error: updateError } = await sb
      .from("orders")
      .update({ status: newStatus })
      .eq("id", currentOrderId);
    if (updateError) throw updateError;

    await sb.from("order_status_history").insert({
      order_id: currentOrderId,
      ancien_statut: current.status,
      nouveau_statut: newStatus,
      changed_by: currentUser?.id || null,
    });

    toast(`Statut mis à jour → ${STATUS_LABELS[newStatus]}`, "success");
    closeModal();
    await loadOrders();
    await loadStats();
  } catch (e) {
    toast("Erreur mise à jour : " + e.message, "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="ti ti-refresh"></i> Mettre à jour';
    }
  }
}

// ── EXPORT CSV ──────────────────────────────────────────────────
async function exportCSV() {
  try {
    toast("Génération du CSV…", "info");

    const { data } = await sb
      .from("orders")
      .select(
        `numero_commande, montant_total, status, created_at, customers(nom, telephone, email, adresse)`,
      )
      .order("created_at", { ascending: false });

    if (!data || !data.length) {
      toast("Aucune commande à exporter", "error");
      return;
    }

    const headers = [
      "N° Commande",
      "Client",
      "Téléphone",
      "Email",
      "Adresse",
      "Montant (F)",
      "Statut",
      "Date",
    ];
    const rows = data.map((o) => [
      o.numero_commande,
      o.customers?.nom || "",
      o.customers?.telephone || "",
      o.customers?.email || "",
      o.customers?.adresse || "",
      o.montant_total,
      STATUS_LABELS[o.status] || o.status,
      fmtDate(o.created_at),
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
    a.download = `commandes_dlsion_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Export CSV téléchargé ✓", "success");
  } catch (e) {
    toast("Erreur export : " + e.message, "error");
  }
}

// ── REFRESH ─────────────────────────────────────────────────────
async function refreshAll() {
  await loadStats();
  await loadOrders();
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

// ── EVENTS ──────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("modalOrder")?.addEventListener("click", (e) => {
    if (e.target === document.getElementById("modalOrder")) closeModal();
  });
  
  document.getElementById("modalConfirm")?.addEventListener("click", (e) => {
    if (e.target === document.getElementById("modalConfirm")) {
      document.getElementById("modalConfirm").classList.remove("open");
      pendingDeleteOrder = null;
    }
  });
  
  document
    .querySelectorAll(".nav-link")
    .forEach((l) => l.addEventListener("click", closeMobileMenu));

  // Vérifier la taille d'écran pour définir la vue par défaut
  if (window.innerWidth <= 768) {
    setView("cards");
  } else {
    setView("table");
  }
});

// ── INIT ─────────────────────────────────────────────────────────
async function init() {
  const ok = await checkAuth();
  if (!ok) return;
  await loadStats();
  await loadOrders();
}

// Exposer globalement
window.toggleMobileMenu = toggleMobileMenu;
window.closeMobileMenu = closeMobileMenu;
window.filterOrders = filterOrders;
window.goPage = goPage;
window.openOrderDetail = openOrderDetail;
window.closeModal = closeModal;
window.updateOrderStatus = updateOrderStatus;
window.exportCSV = exportCSV;
window.refreshAll = refreshAll;
window.setView = setView;
window.confirmDeleteOrder = confirmDeleteOrder;
window.executeDeleteOrder = executeDeleteOrder;

init();