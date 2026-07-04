"use strict";

// ── CONFIG SUPABASE ─────────────────────────────────────────────
// ⚠️ REMPLACEZ CES VALEURS PAR CELLES DE VOTRE PROJET SUPABASE ⚠️
const SUPABASE_URL = "https://yrdjnsteaoajypgzqrbs.supabase.co";
const SUPABASE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlyZGpuc3RlYW9hanlwZ3pxcmJzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA1NzYwMDQsImV4cCI6MjA5NjE1MjAwNH0.CtraI2nEk7qPGYtHt7BOKFIrfTCU_NoXG7jP6_2lxZY";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ── RÔLES ET REDIRECTIONS ──────────────────────────────────────
const ROLE_REDIRECTIONS = {
  admin: "dashboard.html",
  commercial: "dashboard.html",
  patron: "dashboard.html",
  livreur: "livraison.html",
};

const DASHBOARD_ROLES = ["admin", "commercial", "patron"];

/**
 * Redirige l'utilisateur vers la page appropriée selon son rôle
 * @param {string} userId - L'ID de l'utilisateur
 */
async function redirectBasedOnRole(userId) {
  if (!userId) {
    window.location.href = "login.html";
    return;
  }

  try {
    // Vérifier si l'utilisateur existe dans admin_users
    const { data: adminUser, error } = await sb
      .from("admin_users")
      .select("id, role, is_active")
      .eq("id", userId)
      .maybeSingle();

    // Cas 1: Utilisateur NON présent dans admin_users
    if (error || !adminUser) {
      window.location.href = "en-attente.html";
      return;
    }

    // Cas 2: Utilisateur présent mais NON actif
    if (!adminUser.is_active) {
      window.location.href = "en-attente.html";
      return;
    }

    // Cas 3: Utilisateur actif - redirection selon le rôle
    const role = adminUser.role;

    // Récupérer la redirection correspondante
    const redirectUrl = ROLE_REDIRECTIONS[role];

    if (redirectUrl) {
      window.location.href = redirectUrl;
      return;
    }

    // Fallback: si rôle non reconnu, rediriger vers la boutique
    window.location.href = "index.html";
  } catch (err) {
    console.error("Erreur lors de la redirection:", err);
    window.location.href = "login.html";
  }
}

/**
 * Vérifie la session actuelle et redirige si nécessaire
 */
async function checkSessionAndRedirect() {
  const url = new URL(window.location.href);
  const type = url.searchParams.get("type");
  const hash = window.location.hash;

  // Gestion du reset password
  if (type === "recovery" || hash.includes("type=recovery")) {
    switchMode("reset");
    return false;
  }

  const {
    data: { session },
  } = await sb.auth.getSession();

  if (session) {
    await redirectBasedOnRole(session.user.id);
    return true;
  }

  // Si un token est présent dans l'URL (magic link)
  if (hash && hash.includes("access_token")) {
    const { data, error } = await sb.auth.getUser();
    if (!error && data.user) {
      await redirectBasedOnRole(data.user.id);
      return true;
    }
  }

  return false;
}

// ── AUTHENTIFICATION ────────────────────────────────────────────

/**
 * Connexion avec email/mot de passe
 */
async function doLogin() {
  const email = document.getElementById("login-email").value.trim();
  const pass = document.getElementById("login-pass").value;

  if (!email || !pass) {
    showMsg("login-msg", "error", "Email et mot de passe requis");
    return;
  }

  const btn = document.getElementById("login-btn");
  setLoading(btn, true, "Connexion...");

  try {
    const { data, error } = await sb.auth.signInWithPassword({
      email,
      password: pass,
    });

    setLoading(
      btn,
      false,
      '<i class="fas fa-arrow-right-to-bracket"></i>Se connecter'
    );

    if (error) {
      showMsg("login-msg", "error", "Email ou mot de passe incorrect");
      return;
    }

    // Rediriger selon le rôle
    await redirectBasedOnRole(data.session.user.id);
  } catch (err) {
    setLoading(
      btn,
      false,
      '<i class="fas fa-arrow-right-to-bracket"></i>Se connecter'
    );
    showMsg("login-msg", "error", "Une erreur est survenue");
  }
}

/**
 * Connexion par lien magique
 */
async function doMagicLink() {
  const email = document.getElementById("login-email").value.trim();

  if (!email) {
    showMsg("login-msg", "error", "Entrez votre email d'abord");
    return;
  }

  try {
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin + "/login.html" },
    });

    if (error) {
      showMsg("login-msg", "error", error.message);
      return;
    }

    showMsg(
      "login-msg",
      "info",
      `<i class="fas fa-envelope"></i> Lien magique envoyé à ${email}. Vérifiez votre boîte mail.`
    );
  } catch (err) {
    showMsg("login-msg", "error", "Une erreur est survenue");
  }
}

/**
 * Création de compte client
 */
async function doRegister() {
  const name = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim();
  const pass = document.getElementById("reg-pass").value;
  const pass2 = document.getElementById("reg-pass2").value;

  if (!name) {
    showMsg("register-msg", "error", "Votre nom est requis");
    return;
  }

  if (!email) {
    showMsg("register-msg", "error", "L'email est requis");
    return;
  }

  if (!pass || pass.length < 8) {
    showMsg(
      "register-msg",
      "error",
      "Le mot de passe doit contenir au moins 8 caractères"
    );
    return;
  }

  if (pass !== pass2) {
    showMsg("register-msg", "error", "Les mots de passe ne correspondent pas");
    return;
  }

  const btn = document.getElementById("register-btn");
  setLoading(btn, true, "Création du compte...");

  try {
    const { data: authData, error: authError } = await sb.auth.signUp({
      email,
      password: pass,
      options: {
        data: { full_name: name },
        emailRedirectTo: window.location.origin + "/login.html",
      },
    });

    if (authError) {
      const msg = authError.message.includes("already registered")
        ? "Un compte existe déjà avec cet email. <a href='#' onclick=\"switchMode('login')\">Se connecter</a>"
        : authError.message;
      showMsg("register-msg", "error", msg);
      setLoading(
        btn,
        false,
        '<i class="fas fa-user-plus"></i>Créer mon compte'
      );
      return;
    }

    setLoading(
      btn,
      false,
      '<i class="fas fa-user-plus"></i>Créer mon compte'
    );

    if (authData.session) {
      showMsg(
        "register-msg",
        "success",
        "Compte créé avec succès ! Redirection..."
      );
      setTimeout(() => (window.location.href = "index.html"), 1200);
    } else {
      showMsg(
        "register-msg",
        "info",
        `<i class="fas fa-envelope"></i> Un email de confirmation a été envoyé à <strong>${email}</strong>. Cliquez sur le lien pour activer votre compte.`
      );
      document.getElementById("register-btn").style.display = "none";
    }
  } catch (err) {
    setLoading(
      btn,
      false,
      '<i class="fas fa-user-plus"></i>Créer mon compte'
    );
    showMsg("register-msg", "error", "Une erreur est survenue");
  }
}

// ── MOT DE PASSE OUBLIÉ ─────────────────────────────────────────

function showForgot() {
  const email = document.getElementById("login-email").value.trim();
  if (email) document.getElementById("forgot-email").value = email;
  switchMode("forgot");
}

async function doForgot() {
  const email = document.getElementById("forgot-email").value.trim();

  if (!email) {
    showMsg("forgot-msg", "error", "Email requis");
    return;
  }

  try {
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + "/login.html?type=recovery",
    });

    if (error) {
      showMsg("forgot-msg", "error", error.message);
      return;
    }

    showMsg(
      "forgot-msg",
      "success",
      `Lien de réinitialisation envoyé à ${email}. Vérifiez votre boîte mail.`
    );
  } catch (err) {
    showMsg("forgot-msg", "error", "Une erreur est survenue");
  }
}

// ── RÉINITIALISATION MOT DE PASSE ──────────────────────────────

async function doReset() {
  const pass = document.getElementById("reset-pass").value;

  if (!pass || pass.length < 8) {
    showMsg("reset-msg", "error", "Minimum 8 caractères");
    return;
  }

  try {
    const { error } = await sb.auth.updateUser({ password: pass });

    if (error) {
      showMsg("reset-msg", "error", error.message);
      return;
    }

    showMsg(
      "reset-msg",
      "success",
      "Mot de passe mis à jour ! Redirection..."
    );
    setTimeout(() => (window.location.href = "login.html"), 1500);
  } catch (err) {
    showMsg("reset-msg", "error", "Une erreur est survenue");
  }
}

// ── UI HELPERS ──────────────────────────────────────────────────

/**
 * Bascule entre les onglets (login / register)
 */
function switchMode(mode) {
  document.querySelectorAll(".auth-panel").forEach((p) => p.classList.remove("active"));
  document.getElementById("panel-" + mode)?.classList.add("active");

  document.querySelectorAll(".auth-tab").forEach((t) => t.classList.remove("active"));
  if (mode === "login") document.getElementById("tab-login")?.classList.add("active");
  if (mode === "register") document.getElementById("tab-register")?.classList.add("active");
}

/**
 * Affiche la force du mot de passe
 */
function checkStrength(pass) {
  const bar = document.getElementById("strength-bar") || document.getElementById("strength-bar2");
  const fill = document.getElementById("strength-fill") || document.getElementById("strength-fill2");
  const hint = document.getElementById("strength-hint");

  if (!bar || !fill) return;
  bar.style.display = "block";
  if (hint) hint.style.display = "block";

  let score = 0;
  if (pass.length >= 8) score++;
  if (pass.length >= 12) score++;
  if (/[A-Z]/.test(pass)) score++;
  if (/[0-9]/.test(pass)) score++;
  if (/[^A-Za-z0-9]/.test(pass)) score++;

  const levels = [
    { pct: 20, color: "#dc2626", label: "Très faible" },
    { pct: 40, color: "#f59e0b", label: "Faible" },
    { pct: 60, color: "#eab308", label: "Moyen" },
    { pct: 80, color: "#22c55e", label: "Fort" },
    { pct: 100, color: "#16a34a", label: "Très fort" },
  ];

  const level = levels[Math.min(score - 1, 4)] || levels[0];
  fill.style.width = level.pct + "%";
  fill.style.background = level.color;
  if (hint) {
    hint.style.color = level.color;
    hint.textContent = level.label;
  }
}

/**
 * Affiche/masque le mot de passe
 */
function togglePass(inputId, btn) {
  const input = document.getElementById(inputId);
  const icon = btn.querySelector("i");
  if (input.type === "password") {
    input.type = "text";
    icon.className = "fas fa-eye-slash";
  } else {
    input.type = "password";
    icon.className = "fas fa-eye";
  }
}

/**
 * Affiche un message dans le conteneur spécifié
 */
function showMsg(id, type, html) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = "msg show " + type;
  const icons = {
    error: '<i class="fas fa-circle-xmark"></i> ',
    success: '<i class="fas fa-circle-check"></i> ',
    warning: '<i class="fas fa-triangle-exclamation"></i> ',
    info: '<i class="fas fa-circle-info"></i> ',
  };
  el.innerHTML = (icons[type] || icons.info) + html;
}

/**
 * Gère l'état de chargement des boutons
 */
function setLoading(btn, on, label) {
  btn.disabled = on;
  btn.innerHTML = on ? '<div class="spinner"></div>' + label : label;
}

// ── EVENTS ──────────────────────────────────────────────────────

// Enter key support
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const active = document.querySelector(".auth-panel.active")?.id;
  if (active === "panel-login") doLogin();
  else if (active === "panel-register") doRegister();
  else if (active === "panel-forgot") doForgot();
  else if (active === "panel-reset") doReset();
});

// ── INIT ────────────────────────────────────────────────────────

// Vérifier la session au chargement
checkSessionAndRedirect();

// Exposer les fonctions globalement pour les onclick HTML
window.switchMode = switchMode;
window.doLogin = doLogin;
window.doMagicLink = doMagicLink;
window.doRegister = doRegister;
window.showForgot = showForgot;
window.doForgot = doForgot;
window.doReset = doReset;
window.togglePass = togglePass;
window.checkStrength = checkStrength;
window.showMsg = showMsg;
window.setLoading = setLoading;