import { useEffect, useMemo, useRef, useState } from "react";
import { api, getToken, setToken } from "./api";
import {
  BlogPanel,
  BrandKitPanel,
  CarouselEditor,
  CommentsThread,
  DeliveryPanel,
  DiffusionPlan,
  groupDeliveriesByNetwork,
  ExportPackButton,
  LegalFields,
  PlacementPreview,
  QueueView,
  RemindersBell,
  VideoPanel,
  NET_COLORS,
  networkLabelFr,
} from "./studioPro";

const EMPTY_BRIEF = {
  product_name: "",
  offer_text: "",
  tone: "promo",
  networks: ["instagram"],
  format: "feed",
  content_type: "product", // product | pack
  pack_items: "",
};

const PIPELINE = [
  { id: "draft", label: "Brouillon" },
  { id: "in_review", label: "Validation" },
  { id: "approved", label: "Approuvé" },
  { id: "scheduled", label: "Planifié" },
  { id: "published", label: "Publié" },
];

const TEMPLATES = [
  {
    title: "Pack chauffage",
    desc: "Offre flash · affiche Facebook",
    brief: {
      content_type: "pack",
      product_name: "PACK CHAUFFAGE CENTRAL",
      offer_text: "2500 DT",
      pack_items: "1 chaudière BOSCH\n3 radiateurs DEFI de 8 éléments\n1 sèche-serviettes\n4 couples de robinets radiateur\n3 kits radiateur",
      tone: "urgence",
      format: "feed",
      networks: ["facebook", "instagram"],
    },
  },
  {
    title: "Promo week-end",
    desc: "IG + FB · 1 produit",
    brief: { content_type: "product", tone: "urgence", offer_text: "−20 % ce week-end", format: "feed", networks: ["instagram", "facebook"] },
  },
  {
    title: "Nouveauté rayon",
    desc: "Multi-réseaux · ton pro",
    brief: { content_type: "product", tone: "pro", offer_text: "Nouveau chez Bricodari", format: "feed", networks: ["instagram", "facebook", "tiktok"] },
  },
  {
    title: "Story flash",
    desc: "IG + TikTok vertical",
    brief: { tone: "fun", offer_text: "Offre flash", format: "story", networks: ["instagram", "tiktok"] },
  },
];

const NETWORK_OPTIONS = [
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Facebook" },
  { id: "tiktok", label: "TikTok" },
  { id: "pinterest", label: "Pinterest" },
  { id: "tumblr", label: "Tumblr" },
  { id: "reddit", label: "Reddit" },
];

function postNetworks(post) {
  if (post?.networks?.length) return post.networks;
  if (typeof post?.network === "string" && post.network.includes(",")) {
    return post.network.split(",").map((s) => s.trim()).filter(Boolean);
  }
  if (post?.network) return [post.network];
  return ["instagram"];
}

function networkLabel(id) {
  return NETWORK_OPTIONS.find((n) => n.id === id)?.label || id;
}

function NetworkBadges({ post }) {
  return (
    <span className="btn-row" style={{ gap: 4 }}>
      {postNetworks(post).map((n) => (
        <span className="badge" key={n}>{networkLabel(n)}</span>
      ))}
    </span>
  );
}

/** Choix multi réseaux */
function NetworkPicker({ value = [], onChange, disabled = false, size = "md" }) {
  const selected = value.length ? value : [];
  function toggle(id) {
    if (disabled) return;
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    onChange(next);
  }
  return (
    <div className={`net-picker ${size === "sm" ? "sm" : ""}`}>
      {NETWORK_OPTIONS.map((n) => (
        <button
          key={n.id}
          type="button"
          className={`net-pick ${selected.includes(n.id) ? "on" : ""}`}
          disabled={disabled}
          onClick={() => toggle(n.id)}
        >
          <span className="net-pick-check">{selected.includes(n.id) ? "✓" : ""}</span>
          {n.label}
        </button>
      ))}
    </div>
  );
}

const ACTION_LABELS = {
  submit: "Envoyer en validation",
  approve: "Approuver",
  reject: "Demander des corrections",
  schedule: "Planifier",
  publish: "Publier maintenant",
  reopen: "Remettre en brouillon",
  back_to_draft: "Remettre en brouillon",
};

function statusLabel(s) {
  return (
    {
      draft: "Brouillon",
      in_review: "En validation",
      approved: "Approuvé",
      scheduled: "Planifié",
      published: "Publié",
      rejected: "À retravailler",
      ready: "Approuvé",
    }[s] || s
  );
}

function Icon({ name }) {
  const c = { fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" };
  switch (name) {
    case "home":
      return <svg viewBox="0 0 24 24" {...c}><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" /></svg>;
    case "plus":
      return <svg viewBox="0 0 24 24" {...c}><path d="M12 5v14M5 12h14" /></svg>;
    case "pipeline":
      return <svg viewBox="0 0 24 24" {...c}><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="16" rx="1.5" /><rect x="17" y="4" width="5" height="16" rx="1.5" /></svg>;
    case "calendar":
      return <svg viewBox="0 0 24 24" {...c}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>;
    case "library":
      return <svg viewBox="0 0 24 24" {...c}><rect x="3" y="4" width="7" height="7" rx="1.5" /><rect x="14" y="4" width="7" height="7" rx="1.5" /><rect x="3" y="13" width="7" height="7" rx="1.5" /><rect x="14" y="13" width="7" height="7" rx="1.5" /></svg>;
    case "posts":
      return <svg viewBox="0 0 24 24" {...c}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>;
    case "chat":
      return <svg viewBox="0 0 24 24" {...c}><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z" /></svg>;
    case "templates":
      return <svg viewBox="0 0 24 24" {...c}><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><path d="M17 14v6M14 17h6" /></svg>;
    case "batch":
      return <svg viewBox="0 0 24 24" {...c}><rect x="7" y="7" width="13" height="13" rx="2" /><path d="M4 16V6a2 2 0 0 1 2-2h10" /><path d="M11 13.5l2 2 3.5-4" /></svg>;
    case "users":
      return <svg viewBox="0 0 24 24" {...c}><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.3c1.8.8 3 2.6 3 4.7" /></svg>;
    case "settings":
      return <svg viewBox="0 0 24 24" {...c}><circle cx="12" cy="12" r="3" /><path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>;
    default:
      return null;
  }
}

const NAV_GROUPS = [
  { id: "overview", label: "" },
  { id: "make", label: "Créer" },
  { id: "follow", label: "Suivre et publier" },
  { id: "admin", label: "Administration" },
];

const NAV = [
  { id: "home", group: "overview", label: "Tableau de bord", hint: "Vue d’ensemble et priorités", icon: "home" },
  { id: "create", group: "make", label: "Composer", hint: "Produit, textes, visuel, relecture", icon: "plus", edit: true },
  { id: "chat", group: "make", label: "Assistant IA", hint: "Créer par conversation", icon: "chat", edit: true },
  { id: "pipeline", group: "follow", label: "Pipeline", hint: "Brouillon, validation, planifié", icon: "pipeline" },
  { id: "calendar", group: "follow", label: "Calendrier", hint: "Dates de sortie", icon: "calendar" },
  { id: "posts", group: "follow", label: "Publications", hint: "Toutes les affiches", icon: "posts" },
  { id: "users", group: "admin", label: "Équipe", hint: "Utilisateurs et rôles", icon: "users", admin: true },
  { id: "settings", group: "admin", label: "Réglages", hint: "IA, réseaux sociaux, liaisons", icon: "settings", admin: true },
  // Conservés mais masqués
  { id: "library", label: "Bibliothèque", icon: "library", hidden: true },
  { id: "queue", label: "File d’attente", icon: "pipeline", edit: true, hidden: true },
  { id: "batch", label: "Série", icon: "batch", edit: true, hidden: true },
  { id: "templates", label: "Mes modèles", icon: "templates", edit: true, hidden: true },
];

const DRAWER_TABS = [
  { id: "content", label: "Textes", hint: "Légende sociale et contenu long Tumblr, Reddit." },
  { id: "diffusion", label: "Diffusion", hint: "Réseaux, emplacements et état d’envoi." },
  { id: "media", label: "Médias", hint: "Vidéo Reel / TikTok et carrousel." },
  { id: "control", label: "Contrôle", hint: "Mentions légales et vérification du prix." },
  { id: "team", label: "Équipe", hint: "Commentaires internes et historique." },
];

function Login({ onSuccess }) {
  const [email, setEmail] = useState("admin@bricodari.tn");
  const [password, setPassword] = useState("ChangeMe123!");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const data = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setToken(data.access_token);
      onSuccess(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <section className="login-visual">
        <div>
          <div className="logo-row">
            <div className="brand-mark">B</div>
            <span>Bricodari Social Studio</span>
          </div>
          <h1>Créez et publiez vos affiches</h1>
          <p>Validation interne avant diffusion</p>
        </div>
        <div className="login-mock">
          <div className="bar"><i /><i /><i /></div>
          <div className="shot" />
            <div className="copy">
            <strong>Pipeline</strong>
            <div>Brouillon Validation Approuvé Planifié Publié</div>
          </div>
        </div>
      </section>
      <section className="login-side">
        <form className="login-card" onSubmit={submit}>
          <h2>Connexion</h2>
          <p className="sub">Création et publication Bricodari</p>
          {error ? <div className="error">{error}</div> : null}
          <div className="field">
            <label>Email</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
          </div>
          <div className="field">
            <label>Mot de passe</label>
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required />
          </div>
          <button className="btn btn-primary" disabled={loading}>
            {loading ? "Connexion…" : "Se connecter"}
          </button>
        </form>
      </section>
    </div>
  );
}

function catalogProductsUrl(term, category, limit = 20) {
  const params = new URLSearchParams();
  params.set("limit", String(limit));
  const query = (term || "").trim();
  if (query.length >= 2) params.set("q", query);
  if ((category || "").trim()) params.set("category", category.trim());
  return `/catalog/products?${params.toString()}`;
}

function CategoryFilter({ value, options, onChange, id = "cat-filter" }) {
  return (
    <div className="cat-filter">
      <label htmlFor={id}>Catégorie</label>
      <select
        id={id}
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Toutes les catégories</option>
        {(options || []).map((c) => (
          <option key={c.name} value={c.name}>
            {c.name} ({c.count})
          </option>
        ))}
      </select>
    </div>
  );
}

function ProductPicker({ value, onChange, onPick, selected }) {
  const [open, setOpen] = useState(false); // pliée par défaut
  const [q, setQ] = useState(value || "");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState("");
  const [catalogInfo, setCatalogInfo] = useState(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    setQ(value || "");
  }, [value]);

  useEffect(() => {
    api("/catalog/categories?limit=80")
      .then((rows) => setCategories(rows || []))
      .catch(() => setCategories([]));
    api("/catalog/status")
      .then((row) => setCatalogInfo(row || null))
      .catch(() => setCatalogInfo(null));
  }, []);

  async function refreshCatalog() {
    setSyncing(true);
    try {
      const row = await api("/catalog/sync", { method: "POST" });
      setCatalogInfo(row || null);
      const cats = await api("/catalog/categories?limit=80");
      setCategories(cats || []);
    } catch (err) {
      setCatalogInfo((prev) => ({ ...(prev || {}), ok: false, message: err.message }));
    } finally {
      setSyncing(false);
    }
  }

  const syncLabel = (() => {
    if (syncing || catalogInfo?.running) return "Mise à jour du catalogue…";
    const raw = catalogInfo?.last_success_at;
    if (!raw) return catalogInfo?.ok === false ? "Catalogue non synchronisé" : "Catalogue pas encore synchronisé depuis le site";
    const when = new Date(raw);
    if (Number.isNaN(when.getTime())) return "Catalogue synchronisé";
    return `Catalogue mis à jour le ${when.toLocaleString("fr-FR")}`;
  })();

  function loadCatalog(term, cat = category) {
    setLoading(true);
    return api(catalogProductsUrl(term, cat, 20))
      .then((rows) => {
        setItems(rows || []);
        setActive(0);
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (!open) return undefined;
    const term = q.trim();
    const delay = term.length >= 2 ? 220 : 0;
    const t = setTimeout(() => loadCatalog(term, category), delay);
    return () => clearTimeout(t);
  }, [q, open, category]);

  function pick(row) {
    const label = row.display_name || row.name || "";
    onChange(label);
    onPick?.(row);
    setQ(label);
    setOpen(false);
  }

  function useCustom() {
    const name = q.trim();
    if (!name) return;
    onChange(name);
    onPick?.(null);
    setOpen(false);
  }

  function clearAll() {
    setQ("");
    onChange("");
    onPick?.(null);
    setOpen(true);
    loadCatalog("", category);
  }

  const term = q.trim();
  const showCustom =
    open &&
    term.length >= 2 &&
    !items.some((r) => (r.name || "").toLowerCase() === term.toLowerCase());
  const optionsCount = (showCustom ? 1 : 0) + items.length;

  function onKeyDown(e) {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(optionsCount - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (showCustom && active === 0) useCustom();
      else {
        const idx = showCustom ? active - 1 : active;
        if (items[idx]) pick(items[idx]);
      }
    }
  }

  const mode = selected?.permalink ? "linked" : term ? "custom" : "idle";

  return (
    <div className={`product-picker ${open ? "is-open" : ""} ${mode}`}>
      <CategoryFilter
        id="cat-filter-product"
        value={category}
        options={categories}
        onChange={(next) => {
          setCategory(next);
          setOpen(true);
        }}
      />
      <div className="picker-anchor">
        <div className="picker-shell">
          <span className="picker-ico" aria-hidden>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16.5 16.5 21 21" strokeLinecap="round" />
            </svg>
          </span>
          <input
            placeholder={category ? `Dans « ${category} »…` : "Rechercher dans le catalogue Bricodari…"}
            value={q}
            autoComplete="off"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            onClick={() => {
              setOpen(true);
              if (!items.length) loadCatalog(q, category);
            }}
            onChange={(e) => {
              const next = e.target.value;
              setQ(next);
              onChange(next);
              onPick?.(null);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => setTimeout(() => setOpen(false), 160)}
          />
          {q ? (
            <button type="button" className="picker-clear" title="Effacer" onMouseDown={(e) => e.preventDefault()} onClick={clearAll}>
              ×
            </button>
          ) : null}
          <button
            type="button"
            className="picker-chevron"
            aria-label="Ouvrir le catalogue"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const next = !open;
              setOpen(next);
              if (next) loadCatalog(q, category);
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        {open ? (
          <div className="picker-menu" role="listbox">
            <div className="picker-menu-head">
              <span>
                {category
                  ? category
                  : term.length >= 2
                    ? "Résultats"
                    : "Suggestions catalogue"}
              </span>
              <span>{items.length} produit{items.length > 1 ? "s" : ""}</span>
            </div>
            {showCustom ? (
              <button
                type="button"
                className={`picker-item custom ${active === 0 ? "active" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(0)}
                onClick={useCustom}
              >
                <span className="picker-avatar custom-av">+</span>
                <span className="picker-body">
                  <span className="picker-name">Créer « {term} »</span>
                  <span className="picker-meta">Produit hors site — saisie libre autorisée</span>
                </span>
              </button>
            ) : null}
            {items.map((row, i) => {
              const idx = showCustom ? i + 1 : i;
              return (
                <button
                  key={row.id}
                  type="button"
                  className={`picker-item ${active === idx ? "active" : ""}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => pick(row)}
                >
                  {row.image_url ? (
                    <img className="picker-avatar img" src={row.image_url} alt="" />
                  ) : (
                    <span className="picker-avatar">
                      {(row.display_name || row.name || "?").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="picker-body">
                    <span className="picker-name">{row.display_name || row.name}</span>
                    <span className="picker-meta">
                      {[row.is_variation ? "Variation" : null, row.brand, row.category]
                        .filter(Boolean)
                        .join(" · ") || "Bricodari"}
                    </span>
                  </span>
                  <span className="picker-price">
                    {row.display_price != null ? `${row.display_price} ${row.currency || "TND"}` : "—"}
                  </span>
                </button>
              );
            })}
            {!loading && !items.length && !showCustom ? (
              <div className="picker-empty">
                Aucun résultat — saisie libre OK.
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {selected?.permalink || selected?.display_price != null || selected?.image_url ? (
        <div className="picker-selected">
          {selected.image_url ? (
            <img className="picker-selected-photo" src={selected.image_url} alt="" />
          ) : null}
          <div>
            <strong>{selected.display_name || selected.name}</strong>
            <span>
              {[selected.brand, selected.category].filter(Boolean).join(" · ") || "Fiche produit"}
            </span>
            <span className={`picker-pill ${mode === "linked" ? "ok" : "warn"}`} style={{ marginTop: 6 }}>
              {mode === "linked" ? "Catalogue site" : "Hors catalogue"}
            </span>
            {selected.stock_status ? (
              <span className={`picker-pill ${selected.stock_status === "instock" ? "ok" : "warn"}`} style={{ marginTop: 6 }}>
                {selected.stock_status === "instock" ? "En stock" : selected.stock_status === "onbackorder" ? "Sur commande" : "Rupture"}
              </span>
            ) : null}
          </div>
          <div className="picker-selected-aside">
            {selected.display_price != null ? (
              <em>
                {selected.display_price} {selected.currency || "TND"}
              </em>
            ) : null}
            {selected.permalink ? (
              <a href={selected.permalink} target="_blank" rel="noreferrer">
                Voir sur le site
              </a>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="picker-status-row">
          <span className="picker-pill">Cliquez pour parcourir · filtre dès 2 lettres</span>
          {loading ? <span className="picker-loading">Recherche…</span> : null}
        </div>
      )}
      <div className="picker-status-row catalog-sync-row">
        <span className="picker-pill">{syncLabel}</span>
        <button type="button" className="btn btn-sm" disabled={syncing || catalogInfo?.running} onClick={refreshCatalog}>
          {syncing ? "Mise à jour…" : "Mettre à jour depuis le site"}
        </button>
      </div>
    </div>
  );
}

function parsePackItemsText(text) {
  return String(text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i) => {
      const m = line.match(/^(\d+)\s*[x×]?\s+(.+)$/i);
      if (m) return { id: `seed-${i}-${m[2].slice(0, 12)}`, qty: Number(m[1]) || 1, name: m[2].trim(), product_id: null };
      return { id: `seed-${i}-${line.slice(0, 12)}`, qty: 1, name: line, product_id: null };
    });
}

function formatPackItems(lines) {
  return (lines || [])
    .filter((l) => (l.name || "").trim())
    .map((l) => `${Math.max(1, Number(l.qty) || 1)} ${(l.name || "").trim()}`)
    .join("\n");
}

function PackItemsEditor({ value, onChange, onImages }) {
  const [lines, setLines] = useState(() => parsePackItemsText(value));
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pendingQty, setPendingQty] = useState(1);
  const [active, setActive] = useState(0);
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState("");

  useEffect(() => {
    if (formatPackItems(lines) !== String(value || "").trim()) {
      setLines(parsePackItemsText(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    api("/catalog/categories?limit=80")
      .then((rows) => setCategories(rows || []))
      .catch(() => setCategories([]));
  }, []);

  function commit(next) {
    setLines(next);
    onChange(formatPackItems(next));
    onImages?.(next.map((l) => l.image_url).filter(Boolean));
  }

  function loadCatalog(term, cat = category) {
    setLoading(true);
    return api(catalogProductsUrl(term, cat, 20))
      .then((rows) => {
        setItems(rows || []);
        setActive(0);
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => loadCatalog(q, category), q.trim().length >= 2 ? 220 : 0);
    return () => clearTimeout(t);
  }, [q, open, category]);

  async function addProduct(row) {
    if (!row?.name && !row?.display_name) return;
    const qty = Math.max(1, Number(pendingQty) || 1);
    const label = row.display_name || row.name;
    const existing = lines.findIndex((l) => l.product_id && l.product_id === row.id);
    let imageUrl = row.image_url || "";
    if (row.id && !imageUrl) {
      try {
        const media = await api(`/catalog/products/${row.id}/image`);
        imageUrl = media?.image_url || "";
      } catch {
        /* ignore */
      }
    }
    let next;
    if (existing >= 0) {
      next = lines.map((l, i) =>
        i === existing ? { ...l, qty: l.qty + qty, image_url: l.image_url || imageUrl, name: label } : l
      );
    } else {
      next = [
        ...lines,
        {
          id: `p-${row.id}-${Date.now()}`,
          qty,
          name: label,
          product_id: row.id,
          brand: row.brand || "",
          image_url: imageUrl,
        },
      ];
    }
    commit(next);
    setQ("");
    setPendingQty(1);
    setOpen(false);
  }

  function setQty(id, qty) {
    const n = Math.max(1, Math.min(99, Number(qty) || 1));
    commit(lines.map((l) => (l.id === id ? { ...l, qty: n } : l)));
  }

  function bumpQty(id, delta) {
    const line = lines.find((l) => l.id === id);
    if (!line) return;
    setQty(id, line.qty + delta);
  }

  function removeLine(id) {
    commit(lines.filter((l) => l.id !== id));
  }

  function onKeyDown(e) {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[active]) addProduct(items[active]);
    }
  }

  const term = q.trim();
  const units = lines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);

  return (
    <div className="pack-editor">
      <div className="pack-editor-head">
        <div>
          <strong>Composition</strong>
          <span>Produits catalogue · quantités</span>
        </div>
        <span className="pack-count">
          {lines.length} ligne{lines.length > 1 ? "s" : ""}
          {units ? ` · ${units} u.` : ""}
        </span>
      </div>

      <div className="pack-table">
        <div className="pack-table-head">
          <span>Qté</span>
          <span>Produit</span>
          <span />
        </div>

        {lines.length ? (
          lines.map((line, i) => (
            <div className="pack-line" key={line.id}>
              <div className="pack-qty-ctrl">
                <button type="button" onClick={() => bumpQty(line.id, -1)} aria-label="Moins" disabled={line.qty <= 1}>
                  −
                </button>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={line.qty}
                  onChange={(e) => setQty(line.id, e.target.value)}
                  aria-label="Quantité"
                />
                <button type="button" onClick={() => bumpQty(line.id, 1)} aria-label="Plus">
                  +
                </button>
              </div>
              <div className="pack-line-body">
                {line.image_url ? (
                  <img className="pack-line-thumb" src={line.image_url} alt="" />
                ) : (
                  <span className="pack-idx">{String(i + 1).padStart(2, "0")}</span>
                )}
                <div>
                  <strong>{line.name}</strong>
                  <small>{line.brand || "Catalogue Bricodari"}</small>
                </div>
              </div>
              <button type="button" className="pack-remove" onClick={() => removeLine(line.id)} aria-label="Retirer">
                Retirer
              </button>
            </div>
          ))
        ) : (
          <div className="pack-empty">
            <strong>Pack vide</strong>
            <span>Ajoutez des articles depuis le catalogue ci-dessous</span>
          </div>
        )}
      </div>

      <div className="pack-add">
        <div className="pack-add-label">Ajouter un article</div>
        <CategoryFilter
          id="cat-filter-pack"
          value={category}
          options={categories}
          onChange={(next) => {
            setCategory(next);
            setOpen(true);
          }}
        />
        <div className="pack-add-row">
          <div className="pack-qty-ctrl pending">
            <button
              type="button"
              onClick={() => setPendingQty((n) => Math.max(1, n - 1))}
              aria-label="Moins"
              disabled={pendingQty <= 1}
            >
              −
            </button>
            <input
              type="number"
              min={1}
              max={99}
              value={pendingQty}
              onChange={(e) => setPendingQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
              aria-label="Quantité à ajouter"
            />
            <button type="button" onClick={() => setPendingQty((n) => Math.min(99, n + 1))} aria-label="Plus">
              +
            </button>
          </div>

          <div className={`product-picker pack-picker ${open ? "is-open" : ""}`}>
            <div className="picker-anchor">
              <div className="picker-shell">
                <span className="picker-ico" aria-hidden>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <circle cx="11" cy="11" r="6.5" />
                    <path d="M16.5 16.5 21 21" strokeLinecap="round" />
                  </svg>
                </span>
                <input
                  placeholder={category ? `Dans « ${category} »…` : "Rechercher dans le catalogue Bricodari…"}
                  value={q}
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={open}
                  aria-autocomplete="list"
                  onClick={() => {
                    setOpen(true);
                    if (!items.length) loadCatalog(q, category);
                  }}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setOpen(true);
                  }}
                  onKeyDown={onKeyDown}
                  onBlur={() => setTimeout(() => setOpen(false), 160)}
                />
                {q ? (
                  <button
                    type="button"
                    className="picker-clear"
                    title="Effacer"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setQ("");
                      setOpen(true);
                      loadCatalog("", category);
                    }}
                  >
                    ×
                  </button>
                ) : null}
                <button
                  type="button"
                  className="picker-chevron"
                  aria-label="Ouvrir le catalogue"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const next = !open;
                    setOpen(next);
                    if (next) loadCatalog(q, category);
                  }}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              {open ? (
                <div className="picker-menu" role="listbox">
                  <div className="picker-menu-head">
                    <span>
                      {category
                        ? category
                        : term.length >= 2
                          ? "Résultats"
                          : "Suggestions catalogue"}
                    </span>
                    <span>
                      {items.length} produit{items.length > 1 ? "s" : ""}
                      {pendingQty > 1 ? ` · ×${pendingQty}` : ""}
                    </span>
                  </div>
                  {items.map((row, i) => (
                    <button
                      key={row.id}
                      type="button"
                      className={`picker-item ${active === i ? "active" : ""}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => addProduct(row)}
                    >
                    {row.image_url ? (
                      <img className="picker-avatar img" src={row.image_url} alt="" />
                    ) : (
                      <span className="picker-avatar">
                        {(row.display_name || row.name || "?").slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="picker-body">
                      <span className="picker-name">{row.display_name || row.name}</span>
                      <span className="picker-meta">
                        {[row.is_variation ? "Variation" : null, row.brand, row.category]
                          .filter(Boolean)
                          .join(" · ") || "Bricodari"}
                      </span>
                    </span>
                    <span className="picker-price">
                      {row.display_price != null ? `${row.display_price} ${row.currency || "TND"}` : "—"}
                    </span>
                  </button>
                ))}
                {!loading && !items.length ? (
                  <div className="picker-empty">Aucun résultat — essayez un autre mot</div>
                ) : null}
                </div>
              ) : null}
            </div>
            <div className="picker-status-row">
              <span className="picker-pill">Cliquez pour parcourir · filtre dès 2 lettres</span>
              {loading ? <span className="picker-loading">Recherche…</span> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PhonePreview({ network, format, caption, hashtags, imageUrl, imageUrls }) {
  const story = format === "story" || format === "reel";
  const album = (imageUrls?.length ? imageUrls : imageUrl ? [imageUrl] : []).filter(Boolean);
  const [slide, setSlide] = useState(0);
  const current = album[Math.min(slide, Math.max(album.length - 1, 0))] || null;

  useEffect(() => {
    setSlide(0);
  }, [album.join("|")]);

  return (
    <div className="phone">
      <div className="phone-notch" />
      <div className="phone-top">
        <div className="phone-avatar" />
        <div>
          <strong>bricodari</strong>
          <span>{network} · {format}{album.length > 1 ? ` · album ${album.length}` : ""}</span>
        </div>
      </div>
      <div
        className={`phone-media ${story ? "story" : ""}`}
        onClick={() => album.length > 1 && setSlide((s) => (s + 1) % album.length)}
        style={album.length > 1 ? { cursor: "pointer" } : undefined}
      >
        {current ? <img src={current} alt="Aperçu" /> : "Visuel à venir"}
        {album.length > 1 ? (
          <div className="album-dots">
            {album.map((_, i) => (
              <span key={i} className={i === slide ? "on" : ""} />
            ))}
          </div>
        ) : null}
      </div>
      {!story && <div className="phone-actions">♡ &nbsp; 💬 &nbsp; ➤</div>}
      <div className="phone-caption">
        <span className="who">bricodari</span>
        {caption || "La légende s’affiche ici"}
        <div className="tags">{hashtags}</div>
      </div>
    </div>
  );
}

function FlowRail({ status }) {
  const order = ["draft", "in_review", "approved", "scheduled", "published"];
  const short = {
    draft: "Brouillon",
    in_review: "Validation",
    approved: "OK",
    scheduled: "Planif.",
    published: "Live",
  };
  const idx = Math.max(0, order.indexOf(status === "rejected" ? "draft" : status));
  return (
    <div className="flow-rail" role="list" aria-label="Parcours de publication">
      {order.map((s, i) => (
        <div key={s} className={`flow-node ${i < idx ? "done" : i === idx ? "current" : "todo"}`} role="listitem">
          <span className="flow-dot" />
          <span className="flow-label">{short[s]}</span>
          {i < order.length - 1 ? <span className="flow-line" /> : null}
        </div>
      ))}
    </div>
  );
}

const EVENT_ACTION_LABELS = {
  create: "Création",
  edit: "Modification",
  submit: "Envoi en validation",
  approve: "Approbation",
  reject: "Corrections demandées",
  schedule: "Planification",
  publish: "Publication",
  back_to_draft: "Retour brouillon",
  reopen: "Réouverture",
  check: "Contrôle IA",
  video: "Vidéo lancée",
};

const VERDICTS = {
  ok: { icon: "✓", label: "Texte et prix conformes", cls: "ok" },
  warning: { icon: "⚠", label: "À vérifier", cls: "warning" },
  error: { icon: "✗", label: "Erreur détectée", cls: "error" },
};

function QualityBadge({ check, busy, onRun, compact = false }) {
  const [open, setOpen] = useState(false);
  if (busy) return <div className={`qc busy ${compact ? "compact" : ""}`}>🔍 Contrôle du prix et des textes…</div>;
  if (!check) {
    return onRun ? (
      <button type="button" className={`qc idle ${compact ? "compact" : ""}`} onClick={onRun}>
        🔍 Vérifier prix et textes
      </button>
    ) : null;
  }
  if (check.failed) {
    return (
      <div className={`qc warning ${compact ? "compact" : ""}`}>
        ⚠ Contrôle indisponible{check.message ? ` — ${check.message}` : ""}
        {onRun ? (
          <button type="button" className="qc-link" onClick={onRun}>Réessayer</button>
        ) : null}
      </div>
    );
  }
  const v = VERDICTS[check.verdict] || VERDICTS.ok;
  const issues = [...(check.issues || [])];
  return (
    <div className={`qc ${v.cls} ${compact ? "compact" : ""}`}>
      <button type="button" className="qc-head" onClick={() => setOpen((o) => !o)}>
        <span className="qc-icon">{v.icon}</span>
        <span className="qc-title">
          {v.label}
          {check.price_found ? <em> · prix lu : {check.price_found}</em> : null}
        </span>
        <span className="qc-chev">{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div className="qc-body">
          {check.summary ? <p>{check.summary}</p> : null}
          {issues.length ? (
            <ul>
              {issues.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          ) : null}
          {check.price_expected ? (
            <p className="qc-meta">
              Prix attendu : <b>{check.price_expected}</b> · prix lu : <b>{check.price_found || "—"}</b>
            </p>
          ) : null}
          {check.texts?.length ? <p className="qc-meta">Textes lus : {check.texts.join(" · ")}</p> : null}
          {onRun ? (
            <button type="button" className="qc-link" onClick={onRun}>Relancer le contrôle</button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function toLocalInputValue(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function suggestedSlotsForDay(dayDate, existingPosts = []) {
  const base = new Date(dayDate);
  base.setHours(0, 0, 0, 0);
  const dayKey = base.toDateString();
  const dow = base.getDay(); // 0 dimanche
  const hours = dow === 0 || dow === 6 ? [10, 11, 17, 19] : [9, 12, 18, 20];
  const mins = dow === 0 || dow === 6 ? [0, 30, 0, 0] : [0, 30, 0, 30];
  const now = Date.now();
  const busyHours = new Set(
    existingPosts
      .map((p) => {
        const raw = p.scheduled_at || p.published_at;
        if (!raw) return null;
        const dt = new Date(raw);
        return dt.toDateString() === dayKey ? dt.getHours() : null;
      })
      .filter((h) => h != null)
  );

  return hours
    .map((h, i) => {
      const slot = new Date(base);
      slot.setHours(h, mins[i] || 0, 0, 0);
      const conflict = busyHours.has(h);
      return {
        date: slot,
        label: slot.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        past: slot.getTime() <= now,
        conflict,
        score: (conflict ? 2 : 0) + (slot.getTime() <= now ? 5 : 0),
      };
    })
    .filter((s) => !s.past)
    .sort((a, b) => a.score - b.score || a.date - b.date);
}

function ConfirmDialog({
  title,
  message,
  issues,
  tone = "warn", // warn | error | danger | info
  confirmLabel = "Continuer",
  cancelLabel = "Annuler",
  onConfirm,
  onCancel,
}) {
  const icon = tone === "error" || tone === "danger" ? "!" : tone === "info" ? "i" : "?";
  return (
    <div className="modal-backdrop confirm-backdrop" onClick={onCancel}>
      <div className={`modal confirm-modal tone-${tone}`} onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true">
        <div className={`confirm-icon tone-${tone}`} aria-hidden="true">{icon}</div>
        <h3>{title}</h3>
        {message ? <p className="confirm-msg">{message}</p> : null}
        {issues?.length ? (
          <ul className="confirm-issues">
            {issues.map((item, i) => (
              <li key={i}>{String(item).replace(/^•\s*/, "")}</li>
            ))}
          </ul>
        ) : null}
        <div className="btn-row confirm-actions">
          <button className="btn" type="button" onClick={onCancel}>{cancelLabel}</button>
          <button
            className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`}
            type="button"
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

const PLACEMENT_OPTIONS = {
  instagram: [
    { id: "feed", label: "Feed", hint: "Carré / portrait · fil d’actualité" },
    { id: "story", label: "Stories", hint: "9:16 · 24 h" },
    { id: "reel", label: "Reels", hint: "9:16 · découverte" },
  ],
  facebook: [
    { id: "feed", label: "Fil", hint: "Publication page / profil" },
    { id: "story", label: "Stories", hint: "9:16 · éphémère" },
    { id: "reel", label: "Reels", hint: "Vidéo courte" },
  ],
  tiktok: [
    { id: "video", label: "Vidéo", hint: "Publication TikTok" },
    { id: "story", label: "Stories", hint: "éphémère" },
  ],
  pinterest: [
    { id: "pin", label: "Épingle", hint: "Affiche + lien vers le site" },
    { id: "video", label: "Épingle vidéo", hint: "Clip vertical" },
  ],
  tumblr: [
    { id: "photo", label: "Photo", hint: "Post image + légende" },
    { id: "video", label: "Vidéo", hint: "Post vidéo" },
    { id: "link", label: "Lien", hint: "Post vers la fiche produit" },
  ],
  reddit: [
    { id: "post", label: "Publication", hint: "Titre + texte, communauté à choisir" },
  ],
};

function defaultPlacementForFormat(format, network) {
  const fmt = format || "feed";
  const map = { feed: "feed", landscape: "feed", story: "story", reel: "reel" };
  let p = map[fmt] || "feed";
  const allowed = (PLACEMENT_OPTIONS[network] || []).map((x) => x.id);
  if (network === "tiktok" && (p === "reel" || p === "feed")) p = "video";
  if (network === "pinterest") p = fmt === "reel" || fmt === "story" ? "video" : "pin";
  if (network === "tumblr") p = fmt === "reel" || fmt === "story" ? "video" : "photo";
  if (network === "reddit") p = "post";
  if (!allowed.includes(p)) p = allowed[0] || "feed";
  return p;
}

function normalizeClientPlacements(placements, networks, format) {
  const out = {};
  (networks || []).forEach((net) => {
    const allowed = (PLACEMENT_OPTIONS[net] || []).map((x) => x.id);
    let list = [...(placements?.[net] || [])].filter((p) => allowed.includes(p));
    if (!list.length) list = [defaultPlacementForFormat(format, net)];
    out[net] = list;
  });
  return out;
}

function placementsSummary(placements) {
  const parts = [];
  Object.entries(placements || {}).forEach(([net, list]) => {
    if (!list?.length) return;
    const labels = list.map((id) => PLACEMENT_OPTIONS[net]?.find((x) => x.id === id)?.label || id);
    parts.push(`${networkLabel(net)} · ${labels.join(", ")}`);
  });
  return parts;
}

function privacyLabel(level) {
  return {
    PUBLIC_TO_EVERYONE: "Tout le monde",
    MUTUAL_FOLLOW_FRIENDS: "Amis",
    FOLLOWER_OF_CREATOR: "Abonnés",
    SELF_ONLY: "Moi uniquement",
  }[level] || level;
}

function formatFitHint(format, placements) {
  const needsStory = Object.values(placements || {}).some((l) => (l || []).includes("story") || (l || []).includes("reel"));
  const isVertical = format === "story" || format === "reel";
  if (needsStory && !isVertical) {
    return "Astuce Meta : Stories / Reels sont en 9:16 — votre affiche est en format feed. Elle sera adaptée ou recadrée à la publication.";
  }
  if (!needsStory && isVertical) {
    return "Votre créa est en format vertical (story/reel) — idéal pour Stories / Reels.";
  }
  return "";
}

function ScheduleModal({
  onClose,
  onConfirm,
  busy,
  initialDate,
  existingPosts = [],
  title,
  networks: initialNetworks,
  placements: initialPlacements,
  format = "feed",
  allowPublishNow = true,
  saveOnly = false,
  dateOnly = false,
  postTitle = "",
}) {
  const seed = useMemo(() => {
    if (initialDate) {
      const d = new Date(initialDate);
      if (!Number.isNaN(d.getTime())) return d;
    }
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    return d;
  }, [initialDate]);

  const [mode, setMode] = useState("schedule"); // schedule | now
  const [value, setValue] = useState(() => toLocalInputValue(seed));
  const [nets, setNets] = useState(() => (initialNetworks?.length ? [...initialNetworks] : ["instagram"]));
  const [places, setPlaces] = useState(() =>
    normalizeClientPlacements(initialPlacements, initialNetworks?.length ? initialNetworks : ["instagram"], format)
  );

  const dayForSlots = useMemo(() => {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? seed : d;
  }, [value, seed]);

  const slots = useMemo(
    () => suggestedSlotsForDay(dayForSlots, existingPosts),
    [dayForSlots, existingPosts]
  );

  function changeNets(next) {
    setNets(next);
    setPlaces((prev) => normalizeClientPlacements(prev, next, format));
  }

  function togglePlace(net, placeId) {
    setPlaces((prev) => {
      const cur = prev[net] || [];
      const nextList = cur.includes(placeId) ? cur.filter((x) => x !== placeId) : [...cur, placeId];
      const allowed = (PLACEMENT_OPTIONS[net] || []).map((x) => x.id);
      const cleaned = nextList.filter((x) => allowed.includes(x));
      return {
        ...prev,
        [net]: cleaned.length ? cleaned : [defaultPlacementForFormat(format, net)],
      };
    });
  }

  const [creator, setCreator] = useState(null);
  const [creatorError, setCreatorError] = useState("");
  const [privacy, setPrivacy] = useState("");
  const [allowComment, setAllowComment] = useState(false);
  const [allowDuet, setAllowDuet] = useState(false);
  const [allowStitch, setAllowStitch] = useState(false);
  const [inboxConfirmed, setInboxConfirmed] = useState(false);
  const tiktokNeeded = !saveOnly && nets.includes("tiktok");

  useEffect(() => {
    if (!tiktokNeeded) {
      setCreator(null);
      setCreatorError("");
      setPrivacy("");
      return undefined;
    }
    let cancelled = false;
    setCreator(null);
    setCreatorError("");
    setPrivacy("");
    setAllowComment(false);
    setAllowDuet(false);
    setAllowStitch(false);
    setInboxConfirmed(false);
    api("/accounts/social/tiktok/creator")
      .then((info) => {
        if (!cancelled) setCreator(info);
      })
      .catch((err) => {
        if (!cancelled) setCreatorError(err.message || "Compte TikTok indisponible");
      });
    return () => {
      cancelled = true;
    };
  }, [tiktokNeeded]);

  const fit = formatFitHint(format, places);
  const summary = placementsSummary(places);
  const inboxMode = creator?.mode === "inbox";
  const tiktokReady = !tiktokNeeded || Boolean(creator && !creatorError && (inboxMode ? inboxConfirmed : privacy));
  const canSubmit = nets.length > 0 && summary.length > 0 && tiktokReady && (saveOnly || mode === "now" || Boolean(value));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide publish-modal" onClick={(e) => e.stopPropagation()}>
        <div className="publish-head">
          <div>
            <p className="drawer-kicker">Validation</p>
            <h3>{title || "Choisir la date"}</h3>
            {postTitle ? <p className="publish-sub">{postTitle}</p> : (
              <p className="publish-sub">La date suffit. La file d’envoi se crée toute seule.</p>
            )}
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Fermer">×</button>
        </div>

        {allowPublishNow && !saveOnly ? (
          <div className="publish-mode">
            <button type="button" className={`publish-mode-btn ${mode === "schedule" ? "on" : ""}`} onClick={() => setMode("schedule")}>
              📅 Planifier
            </button>
            <button type="button" className={`publish-mode-btn ${mode === "now" ? "on" : ""}`} onClick={() => setMode("now")}>
              ⚡ Publier maintenant
            </button>
          </div>
        ) : null}
        {saveOnly ? (
          <div className="publish-now-note">
            Enregistrez d’abord les réseaux et emplacements. La date de diffusion se choisit après approbation.
          </div>
        ) : null}

        {dateOnly ? (
          <p className="publish-sub">Réseaux déjà choisis : {nets.map(networkLabel).join(", ") || "—"}</p>
        ) : (
        <div className="field">
          <label>1 · Réseaux</label>
          <NetworkPicker value={nets} onChange={changeNets} disabled={busy} />
          {!nets.length ? <small className="field-hint warn">Sélectionnez au moins un réseau</small> : null}
        </div>
        )}

        {!dateOnly && nets.length ? (
          <div className="field">
            <label>2 · Emplacements (où ça apparaît)</label>
            <div className="place-grid">
              {nets.map((net) => (
                <div className="place-card" key={net}>
                  <div className="place-card-head">{networkLabel(net)}</div>
                  <div className="place-options">
                    {(PLACEMENT_OPTIONS[net] || []).map((opt) => {
                      const on = (places[net] || []).includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`place-opt ${on ? "on" : ""}`}
                          disabled={busy}
                          onClick={() => togglePlace(net, opt.id)}
                        >
                          <strong>{opt.label}</strong>
                          <small>{opt.hint}</small>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            {fit ? <small className="field-hint">{fit}</small> : null}
          </div>
        ) : null}

        {mode === "schedule" && !saveOnly ? (
          <>
            <div className="field">
              <label>{dateOnly ? "Quand publier" : "3 · Quand publier"}</label>
              <div className="slot-grid">
                {slots.length ? (
                  slots.map((s) => (
                    <button
                      key={s.date.toISOString()}
                      type="button"
                      className={`slot-chip ${toLocalInputValue(s.date) === value ? "on" : ""} ${s.conflict ? "busy" : ""}`}
                      onClick={() => setValue(toLocalInputValue(s.date))}
                    >
                      {s.label}
                      {s.conflict ? <small>occupé</small> : <small>idéal</small>}
                    </button>
                  ))
                ) : (
                  <div className="empty-inline" style={{ margin: 0, gridColumn: "1 / -1" }}>
                    <strong>Plus de créneau ce jour</strong>
                    <span>Choisissez une autre date ci-dessous.</span>
                  </div>
                )}
              </div>
            </div>
            <div className="field">
              <label>Date & heure exactes</label>
              <input type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />
            </div>
          </>
        ) : mode === "now" && !saveOnly ? (
          <div className="publish-now-note">
            La publication part <strong>tout de suite</strong>. Le statut de chaque réseau s’affiche ensuite.
          </div>
        ) : null}

        {tiktokNeeded ? (
          <div className="tiktok-consent">
            <strong>Envoi TikTok</strong>
            {creatorError ? <p className="field-hint warn">{creatorError}</p> : null}
            {!creator && !creatorError ? <p className="field-hint">Lecture du compte TikTok…</p> : null}
            {creator ? (
              <>
                <p>La vidéo sera envoyée sur <strong>{creator.nickname}</strong>.</p>
                {inboxMode ? (
                  <>
                    <p className="field-hint">TikTok recevra la vidéo dans la boîte de réception du compte. La publication se termine ensuite dans l’application TikTok.</p>
                    <label className="tiktok-check">
                      <input
                        type="checkbox"
                        checked={inboxConfirmed}
                        disabled={busy}
                        onChange={(e) => setInboxConfirmed(e.target.checked)}
                      />
                      J’envoie cette vidéo vers le compte TikTok affiché
                    </label>
                  </>
                ) : (
                  <>
                    <div className="field">
                      <label>Visibilité</label>
                      <select value={privacy} onChange={(e) => setPrivacy(e.target.value)} disabled={busy}>
                        <option value="">Choisir la visibilité</option>
                        {(creator.privacy_level_options || []).map((level) => (
                          <option key={level} value={level}>{privacyLabel(level)}</option>
                        ))}
                      </select>
                    </div>
                    <label className="tiktok-check">
                      <input
                        type="checkbox"
                        checked={allowComment}
                        disabled={busy || creator.comment_disabled}
                        onChange={(e) => setAllowComment(e.target.checked)}
                      />
                      Autoriser les commentaires
                    </label>
                    <label className="tiktok-check">
                      <input
                        type="checkbox"
                        checked={allowDuet}
                        disabled={busy || creator.duet_disabled}
                        onChange={(e) => setAllowDuet(e.target.checked)}
                      />
                      Autoriser le duo
                    </label>
                    <label className="tiktok-check">
                      <input
                        type="checkbox"
                        checked={allowStitch}
                        disabled={busy || creator.stitch_disabled}
                        onChange={(e) => setAllowStitch(e.target.checked)}
                      />
                      Autoriser le collage
                    </label>
                    <p className="field-hint">Tant que l’application n’est pas auditée, le compte TikTok doit être privé et la vidéo reste visible par ce compte seulement.</p>
                  </>
                )}
              </>
            ) : null}
          </div>
        ) : null}

        <div className="publish-recap">
          <strong>Récapitulatif</strong>
          <ul>
            {summary.length ? summary.map((line) => <li key={line}>{line}</li>) : <li>Aucun emplacement</li>}
            {!saveOnly ? (
              <li>
                {mode === "now"
                  ? "Diffusion : maintenant"
                  : `Diffusion : ${value ? new Date(value).toLocaleString("fr-FR") : "—"}`}
              </li>
            ) : (
              <li>Diffusion : à planifier après validation</li>
            )}
            <li>Format créa : {format || "feed"}</li>
          </ul>
        </div>

        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="btn" type="button" onClick={onClose}>Annuler</button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy || !canSubmit}
            onClick={() => {
              const finalPlaces = normalizeClientPlacements(places, nets, format);
              onConfirm({
                mode: saveOnly ? "save" : mode,
                scheduled_at: !saveOnly && mode === "schedule" ? new Date(value).toISOString() : null,
                networks: nets,
                placements: finalPlaces,
                tiktok: tiktokNeeded
                  ? {
                      privacy_level: privacy,
                      allow_comment: allowComment,
                      allow_duet: allowDuet,
                      allow_stitch: allowStitch,
                      confirmed: true,
                    }
                  : null,
              });
            }}
          >
            {busy
              ? "Enregistrement…"
              : saveOnly
                ? "Enregistrer la diffusion"
                : mode === "now"
                  ? "Approuver et publier"
                  : "Approuver et programmer"}
          </button>
        </div>
      </div>
    </div>
  );
}


function RejectModal({ onClose, onConfirm, busy }) {
  const [message, setMessage] = useState("");
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Demander des corrections</h3>
        <p>Le post repasse en À retravailler</p>
        <div className="field">
          <label>Motif</label>
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Prix incorrect ou visuel à revoir" />
        </div>
        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="btn" type="button" onClick={onClose}>Annuler</button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy || !message.trim()}
            onClick={() => onConfirm(message.trim())}
          >
            Renvoyer
          </button>
        </div>
      </div>
    </div>
  );
}

function PostDrawer({ post, posts = [], onClose, onChanged, isAdmin, onDeleted, onDuplicated }) {
  const [editOpen, setEditOpen] = useState(false);
  const [qcBusy, setQcBusy] = useState(false);
  const [events, setEvents] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [approveThenDate, setApproveThenDate] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [capEditing, setCapEditing] = useState(false);
  const [capDraft, setCapDraft] = useState("");
  const [hashDraft, setHashDraft] = useState("");
  const [capBusy, setCapBusy] = useState(false);
  const [capAiBusy, setCapAiBusy] = useState(false);
  const [imgZoom, setImgZoom] = useState(false);
  const [tab, setTab] = useState("content");
  const [confirmDlg, setConfirmDlg] = useState(null); // { title, message, issues, tone, confirmLabel, resolve }

  useEffect(() => {
    setTab("content");
  }, [post?.id]);

  function askConfirm(opts) {
    return new Promise((resolve) => {
      setConfirmDlg({
        title: "Confirmation",
        confirmLabel: "Continuer",
        cancelLabel: "Annuler",
        tone: "warn",
        ...opts,
        resolve,
      });
    });
  }

  function closeConfirm(ok) {
    const r = confirmDlg?.resolve;
    setConfirmDlg(null);
    r?.(Boolean(ok));
  }

  useEffect(() => {
    if (!post) return;
    api(`/posts/${post.id}/events`).then(setEvents).catch(() => setEvents([]));
  }, [post]);

  useEffect(() => {
    setCapEditing(false);
    setCapDraft(post?.caption || "");
    setHashDraft(post?.hashtags || "");
  }, [post?.id]);

  if (!post) return null;

  const canEditCaption = post.status !== "published";
  const canDelete = post.status !== "published" || isAdmin;

  async function runCheck() {
    setQcBusy(true);
    setError("");
    try {
      const updated = await api(`/posts/${post.id}/check`, { method: "POST" });
      onChanged(updated);
      const ev = await api(`/posts/${post.id}/events`);
      setEvents(ev || []);
      return updated.quality_check || null;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setQcBusy(false);
    }
  }

  // Avant l'envoi en validation / l'approbation : contrôle IA du prix et des textes
  async function guardedTransition(action) {
    if (action === "submit" || action === "approve") {
      const wantsBlog = postNetworks(post).some((n) => n === "tumblr" || n === "reddit");
      const blogMissing = [];
      if (!(post.blog_title || "").trim()) blogMissing.push("titre du blog");
      if (!(post.blog_body || "").trim()) blogMissing.push("texte long");
      if (wantsBlog && blogMissing.length) {
        if (
          !(await askConfirm({
            title: "Contenu blog incomplet",
            message: "Tumblr ou Reddit est ciblé, mais le texte long n’est pas prêt.",
            issues: blogMissing.map((m) => `Manque : ${m} (onglet Textes)`),
            tone: "warn",
            confirmLabel: "Continuer quand même",
          }))
        ) {
          setTab("content");
          return;
        }
      }
    }
    if (post.image_url && (action === "submit" || action === "approve")) {
      let qc = post.quality_check;
      if (!qc || qc.image_url !== post.image_url) {
        qc = await runCheck();
        if (
          !qc &&
          !(await askConfirm({
            title: "Contrôle IA indisponible",
            message: "Le contrôle automatique du prix et des textes n’a pas pu être fait.",
            tone: "warn",
            confirmLabel: "Continuer sans contrôle",
          }))
        ) {
          return;
        }
      }
      if (qc && qc.verdict && qc.verdict !== "ok") {
        const issues = (qc.issues || []).length ? qc.issues : qc.summary ? [qc.summary] : [];
        if (
          !(await askConfirm({
            title: qc.verdict === "error" ? "Erreur détectée par le contrôle IA" : "Points à vérifier",
            message: "Le contrôle IA a trouvé des éléments à corriger avant validation.",
            issues,
            tone: qc.verdict === "error" ? "error" : "warn",
            confirmLabel: "Continuer quand même",
          }))
        ) {
          return;
        }
      }
    }
    if (action === "approve") {
      setApproveThenDate(true);
      setScheduleOpen(true);
      return;
    }
    runTransition(action);
  }

  async function removePost() {
    if (
      !(await askConfirm({
        title: "Supprimer cette publication ?",
        message: `« ${post.title || post.product_name} » sera définitivement supprimée.`,
        tone: "danger",
        confirmLabel: "Supprimer",
      }))
    ) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(`/posts/${post.id}`, { method: "DELETE" });
      await onDeleted?.([post.id]);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function duplicatePost() {
    setBusy(true);
    setError("");
    try {
      const copy = await api(`/posts/${post.id}/duplicate`, { method: "POST" });
      await onDuplicated?.(copy);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveNetworks(next, placements) {
    const networks = next.length ? next : ["instagram"];
    const body = {
      networks,
      network: networks.join(","),
    };
    if (placements) {
      body.placements = normalizeClientPlacements(placements, networks, post.format || "feed");
    }
    setError("");
    try {
      const updated = await api(`/posts/${post.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      onChanged(updated);
      return updated;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }

  function startCaptionEdit() {
    setCapDraft(post.caption || "");
    setHashDraft(post.hashtags || "");
    setError("");
    setCapEditing(true);
  }

  async function generateCaptionAI() {
    setCapAiBusy(true);
    setError("");
    try {
      const nets = postNetworks(post);
      const data = await api("/generate/copy", {
        method: "POST",
        body: JSON.stringify({
          product_name: post.product_name || post.title || "",
          offer_text: post.offer_text || "",
          tone: post.tone || "promo",
          network: nets[0] || "instagram",
          networks: nets.length ? nets : ["instagram"],
          format: post.format || "feed",
        }),
      });
      const v = (data.variants || [])[0];
      if (!v) throw new Error("L’IA n’a pas renvoyé de légende");
      setCapDraft(v.caption || "");
      setHashDraft(v.hashtags || "");
      setCapEditing(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setCapAiBusy(false);
    }
  }

  async function saveCaption() {
    setCapBusy(true);
    setError("");
    try {
      const updated = await api(`/posts/${post.id}`, {
        method: "PATCH",
        body: JSON.stringify({ caption: capDraft.trim(), hashtags: hashDraft.trim() }),
      });
      onChanged(updated);
      const ev = await api(`/posts/${post.id}/events`);
      setEvents(ev || []);
      setCapEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setCapBusy(false);
    }
  }

  async function runTransition(action, extra = {}) {
    setBusy(true);
    setError("");
    try {
      const updated = await api(`/posts/${post.id}/transition`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      onChanged(updated);
      const ev = await api(`/posts/${post.id}/events`);
      setEvents(ev || []);
      setRejectOpen(false);
      setScheduleOpen(false);
      setApproveThenDate(false);
      if (action === "schedule" || action === "publish" || action === "approve") {
        setTab("diffusion");
      }
    } catch (err) {
      setError(err.message);
      setScheduleOpen(false);
      setRejectOpen(false);
    } finally {
      setBusy(false);
    }
  }

  const targets = post.next_actions || [];
  const hashtags = (post.hashtags || "")
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const whenLabel = post.published_at
    ? `Publié le ${new Date(post.published_at).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`
    : post.scheduled_at
      ? `Planifié le ${new Date(post.scheduled_at).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`
      : null;

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="drawer-head">
          <div className="drawer-head-main">
            <p className="drawer-kicker">Aperçu publication</p>
            <h2>{post.title || post.product_name}</h2>
            <div className="drawer-head-meta">
              <span className={`badge ${post.status}`}>{statusLabel(post.status)}</span>
              {whenLabel ? <span className="drawer-when">{whenLabel}</span> : null}
            </div>
          </div>
          <button className="drawer-close" type="button" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </div>

        <div className="drawer-toolbar">
          <button
            className="btn btn-sm"
            type="button"
            disabled={busy || post.status === "published"}
            title={post.status === "published" ? "Une publication publiée n’est plus modifiable" : ""}
            onClick={() => setEditOpen(true)}
          >
            ✎ Modifier
          </button>
          <button className="btn btn-sm" type="button" disabled={busy} onClick={duplicatePost}>
            ⧉ Dupliquer
          </button>
          <button
            className="btn btn-sm btn-danger"
            type="button"
            disabled={busy || !canDelete}
            title={canDelete ? "" : "Réservé aux administrateurs (publication déjà publiée)"}
            onClick={removePost}
          >
            🗑 Supprimer
          </button>
          <ExportPackButton postId={post.id} />
        </div>

        <div className="drawer-body">
          <FlowRail status={post.status} />

          <div className="drawer-grid">
          <div className="drawer-media-wrap">
            {post.image_url ? (
              <button
                type="button"
                className="drawer-media-btn"
                title="Agrandir l’image"
                onClick={() => setImgZoom(true)}
              >
                <img className="drawer-media" src={post.image_url} alt="" />
                <span className="drawer-media-zoom">Agrandir</span>
              </button>
            ) : (
              <div className="drawer-media drawer-media-empty">Pas de visuel</div>
            )}
            <div className="drawer-media-networks">
              {postNetworks(post).map((n) => (
                <span className="net-chip" key={n}>{n}</span>
              ))}
            </div>
            {post.image_url ? <PlacementPreview imageUrl={post.image_url} caption={post.caption || ""} /> : null}
          </div>

          <div className="drawer-side">
          {post.rejection_reason ? (
            <div className="error">Corrections demandées : {post.rejection_reason}</div>
          ) : null}
          {error ? <div className="error">{error}</div> : null}

          <div className="drawer-tabs" role="tablist">
            {DRAWER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? "on" : ""}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p className="drawer-tab-hint">{DRAWER_TABS.find((t) => t.id === tab)?.hint}</p>

          {tab === "content" ? (
          <>
          <section className="drawer-copy">
            <div className="drawer-copy-head">
              <h3>Légende</h3>
              {canEditCaption && !capEditing ? (
                <div className="drawer-copy-actions">
                  <button className="btn btn-sm" type="button" disabled={capAiBusy} onClick={generateCaptionAI}>
                    {capAiBusy ? "Rédaction…" : post.caption ? "✨ Réécrire avec l’IA" : "✨ Générer avec l’IA"}
                  </button>
                  <button className="btn btn-sm" type="button" onClick={startCaptionEdit}>
                    {post.caption ? "Modifier" : "Écrire"}
                  </button>
                </div>
              ) : null}
            </div>
            {capEditing ? (
              <div className="drawer-caption-edit">
                <textarea
                  value={capDraft}
                  onChange={(e) => setCapDraft(e.target.value)}
                  placeholder="Texte qui accompagne l’affiche sur Instagram / Facebook…"
                  rows={6}
                  autoFocus
                />
                <input
                  value={hashDraft}
                  onChange={(e) => setHashDraft(e.target.value)}
                  placeholder="#Bricodari #Promo #Tunisie"
                />
                <div className="btn-row">
                  <button className="btn btn-sm" type="button" disabled={capAiBusy} onClick={generateCaptionAI}>
                    {capAiBusy ? "Rédaction…" : "✨ Autre proposition IA"}
                  </button>
                  <button className="btn btn-sm" type="button" onClick={() => setCapEditing(false)}>Annuler</button>
                  <button
                    className="btn btn-primary btn-sm"
                    type="button"
                    disabled={capBusy || !capDraft.trim()}
                    onClick={saveCaption}
                  >
                    {capBusy ? "Enregistrement…" : "Enregistrer la légende"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="drawer-caption">{post.caption || "Aucune légende"}</p>
                {hashtags.length ? (
                  <div className="hash-row">
                    {hashtags.map((tag) => (
                      <span className="hash-chip" key={tag}>{tag.startsWith("#") ? tag : `#${tag}`}</span>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </section>

          <BlogPanel
            post={post}
            disabled={busy || post.status === "published"}
            onChanged={onChanged}
          />
          </>
          ) : null}

          {tab === "diffusion" ? (
          <section className="drawer-copy drawer-diffusion">
            <div className="drawer-copy-head">
              <h3>Diffusion</h3>
            </div>
            <NetworkPicker
              value={postNetworks(post)}
              disabled={busy || post.status === "published"}
              onChange={(next) => {
                if (!next.length) {
                  setError("Choisissez au moins un réseau");
                  return;
                }
                saveNetworks(next, post.placements);
              }}
            />
            <DiffusionPlan post={post} networks={postNetworks(post)} onGoTab={setTab} />
            <ul className="drawer-place-list">
              {(placementsSummary(
                normalizeClientPlacements(post.placements, postNetworks(post), post.format || "feed")
              ) || []).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="drawer-net-hint">
              {post.status === "published"
                ? "Chaque réseau indique s’il est en ligne, avec le lien du post."
                : post.scheduled_at
                  ? `Prévu le ${new Date(post.scheduled_at).toLocaleString("fr-FR")}. L’envoi part tout seul à cette heure.`
                  : "Après validation, choisissez la date. La file se crée toute seule."}
            </p>
            <h3 className="delivery-status-title">Statut par réseau</h3>
            <DeliveryPanel postId={post.id} deliveries={post.deliveries || []} embedded />
          </section>
          ) : null}

          {tab === "media" ? (
          <>
          <VideoPanel
            post={post}
            disabled={busy || post.status === "published"}
            onChanged={onChanged}
          />

          <CarouselEditor
            urls={(post.image_urls?.length ? post.image_urls : post.image_url ? [post.image_url] : [])}
            disabled={busy || post.status === "published"}
            onChange={async (urls) => {
              setBusy(true);
              setError("");
              try {
                const updated = await api(`/posts/${post.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ image_urls: urls, image_url: urls[0] || null }),
                });
                onChanged(updated);
              } catch (err) {
                setError(err.message);
              } finally {
                setBusy(false);
              }
            }}
          />

          </>
          ) : null}

          {tab === "control" ? (
          <>
          <LegalFields
            post={post}
            disabled={busy || post.status === "published"}
            onSave={async (patch) => {
              const updated = await api(`/posts/${post.id}`, { method: "PATCH", body: JSON.stringify(patch) });
              onChanged(updated);
            }}
          />

          {post.image_url ? (
            <section className="drawer-copy">
              <h3>Contrôle IA du prix et des textes</h3>
              <QualityBadge check={post.quality_check} busy={qcBusy} onRun={() => runCheck()} />
            </section>
          ) : null}
          </>
          ) : null}

          {tab === "team" ? (
          <>
          <CommentsThread postId={post.id} />

          <section className="timeline">
            <h3>Historique</h3>
            {!events.length ? (
              <p className="timeline-empty">Pas encore d’événements</p>
            ) : (
              events.map((e) => (
                <div className="tl-item" key={e.id}>
                  <strong>
                    {EVENT_ACTION_LABELS[e.action] || e.action}
                    {e.to_status ? ` → ${statusLabel(e.to_status)}` : ""}
                  </strong>
                  <small>
                    {new Date(e.created_at).toLocaleString("fr-FR")}
                    {e.message ? ` · ${e.message}` : ""}
                  </small>
                </div>
              ))
            )}
          </section>
          </>
          ) : null}
          </div>
          </div>
        </div>

        <div className={`drawer-footer ${!targets.length ? "is-done" : ""}`}>
          <div>
            <strong>
              {post.status === "in_review"
                ? "Approuver et choisir la date"
                : post.status === "approved"
                  ? "Choisir la date"
                  : post.status === "scheduled"
                    ? "Date choisie"
                    : targets.length
                      ? "Prochaine étape"
                      : "Terminé"}
            </strong>
            <small>
              {post.status === "in_review" || post.status === "approved"
                ? "Une seule action : la date. La file se crée toute seule."
                : post.status === "scheduled"
                  ? "L’envoi part tout seul à l’heure prévue."
                  : targets.length
                    ? "Faites avancer cette affiche"
                    : post.status === "published"
                      ? "Vérifiez le lien de chaque réseau"
                      : "Aucune action disponible"}
            </small>
          </div>
          <div className="btn-row drawer-actions">
            {targets.includes("in_review") && (
              <button className="btn btn-primary" disabled={busy || qcBusy} onClick={() => guardedTransition("submit")}>
                {ACTION_LABELS.submit}
              </button>
            )}
            {post.status === "in_review" && targets.includes("approved") && (
              <button className="btn btn-primary" disabled={busy || qcBusy} onClick={() => guardedTransition("approve")}>
                Approuver et choisir la date
              </button>
            )}
            {targets.includes("rejected") && (
              <button className="btn" disabled={busy} onClick={() => setRejectOpen(true)}>
                {ACTION_LABELS.reject}
              </button>
            )}
            {post.status === "approved" && (
              <button className="btn btn-primary" disabled={busy} onClick={() => { setApproveThenDate(false); setScheduleOpen(true); }}>
                Choisir la date
              </button>
            )}
            {post.status === "scheduled" && (
              <button className="btn" disabled={busy} onClick={() => { setApproveThenDate(false); setScheduleOpen(true); }}>
                Changer la date
              </button>
            )}
            {targets.includes("draft") && post.status !== "approved" && (
              <button className="btn" disabled={busy} onClick={() => runTransition("back_to_draft")}>
                {ACTION_LABELS.back_to_draft}
              </button>
            )}
          </div>
        </div>
      </aside>
      </div>

      {imgZoom && post.image_url ? (
        <div className="img-zoom-backdrop" onClick={() => setImgZoom(false)} role="dialog" aria-modal="true">
          <button type="button" className="img-zoom-close" onClick={() => setImgZoom(false)} aria-label="Fermer">×</button>
          <img
            className="img-zoom-pic"
            src={post.image_url}
            alt={post.title || post.product_name || "Affiche"}
            onClick={(e) => e.stopPropagation()}
          />
          <a className="img-zoom-open" href={post.image_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
            Ouvrir dans un onglet
          </a>
        </div>
      ) : null}

      {confirmDlg ? (
        <ConfirmDialog
          title={confirmDlg.title}
          message={confirmDlg.message}
          issues={confirmDlg.issues}
          tone={confirmDlg.tone}
          confirmLabel={confirmDlg.confirmLabel}
          cancelLabel={confirmDlg.cancelLabel}
          onCancel={() => closeConfirm(false)}
          onConfirm={() => closeConfirm(true)}
        />
      ) : null}

      {editOpen ? (
        <EditPostModal
          post={post}
          onClose={() => setEditOpen(false)}
          onSaved={(updated) => {
            setEditOpen(false);
            onChanged(updated);
          }}
        />
      ) : null}

      {scheduleOpen ? (
        <ScheduleModal
          busy={busy}
          postTitle={post.title || post.product_name}
          networks={postNetworks(post)}
          placements={post.placements}
          format={post.format || "feed"}
          title={approveThenDate || post.status === "in_review" ? "Approuver et choisir la date" : "Choisir la date"}
          allowPublishNow
          saveOnly={false}
          dateOnly
          existingPosts={posts.filter((p) => p.id !== post.id && (p.scheduled_at || p.published_at))}
          onClose={() => { setScheduleOpen(false); setApproveThenDate(false); }}
          onConfirm={async ({ mode, scheduled_at, networks, placements, tiktok }) => {
            if (!networks?.length) {
              setError("Choisissez au moins un réseau");
              return;
            }
            if (tiktok) {
              await api(`/accounts/social/tiktok/consent/${post.id}`, {
                method: "POST",
                body: JSON.stringify(tiktok),
              });
            }
            const saved = await saveNetworks(networks, placements);
            if (!saved) return;
            const when = mode === "now" ? new Date().toISOString() : scheduled_at;
            const shouldApprove = approveThenDate || ["in_review", "draft", "rejected"].includes(post.status);
            const tiktokPart = tiktok ? { tiktok } : {};
            setBusy(true);
            setError("");
            try {
              let updated = saved;
              if (shouldApprove) {
                updated = await api(`/posts/${post.id}/transition`, {
                  method: "POST",
                  body: JSON.stringify({ action: "approve", scheduled_at: when, ...tiktokPart }),
                });
              }
              if (updated.status === "approved" || (!shouldApprove && post.status === "approved")) {
                updated = await api(`/posts/${post.id}/transition`, {
                  method: "POST",
                  body: JSON.stringify(
                    mode === "now"
                      ? { action: "publish", ...tiktokPart }
                      : { action: "schedule", scheduled_at: when, ...tiktokPart }
                  ),
                });
              } else if (!shouldApprove && post.status === "scheduled") {
                if (mode === "now") {
                  updated = await api(`/posts/${post.id}/transition`, {
                    method: "POST",
                    body: JSON.stringify({ action: "publish", ...tiktokPart }),
                  });
                } else {
                  updated = await api(`/posts/${post.id}`, {
                    method: "PATCH",
                    body: JSON.stringify({ scheduled_at: when }),
                  });
                }
              }
              onChanged(updated);
              const ev = await api(`/posts/${post.id}/events`);
              setEvents(ev || []);
              setScheduleOpen(false);
              setApproveThenDate(false);
              setTab("diffusion");
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
      {rejectOpen ? (
        <RejectModal
          busy={busy}
          onClose={() => setRejectOpen(false)}
          onConfirm={(message) => runTransition("reject", { message })}
        />
      ) : null}
    </>
  );
}

const GEN_ETA = { copy: 12, image: 55, save: 3 };
const GEN_LABEL = {
  copy: "Rédaction des textes…",
  image: "Génération des 4 visuels…",
  save: "Enregistrement…",
};

function GenProgress({ busy }) {
  const total = GEN_ETA[busy] || 10;
  const [left, setLeft] = useState(total);

  useEffect(() => {
    setLeft(total);
    const started = Date.now();
    const id = setInterval(() => {
      const elapsed = (Date.now() - started) / 1000;
      setLeft(Math.max(0, Math.ceil(total - elapsed)));
    }, 250);
    return () => clearInterval(id);
  }, [busy, total]);

  const pct = Math.min(96, ((total - left) / total) * 100);

  return (
    <div className="gen-progress" role="status" aria-live="polite">
      <div className="gen-progress-top">
        <span className="gen-progress-label">
          <span className="dot-live" />
          {GEN_LABEL[busy] || "Traitement…"}
        </span>
        <span className="gen-progress-eta">{left > 0 ? `~${left}s` : "Presque fini…"}</span>
      </div>
      <div className="gen-progress-track">
        <div className="gen-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="busy-bar" />
    </div>
  );
}

// Styles de la charte Bricodari (d’après les vraies publications Instagram)
const VISUAL_STYLES = [
  {
    id: "prixchoc",
    label: "Prix choc",
    desc: "Gros prix rouge, produit en vedette",
  },
  {
    id: "flash",
    label: "Offre flash",
    desc: "Bandeau rouge, liste + prix (idéal pack)",
  },
  {
    id: "barre",
    label: "Promo prix barré",
    desc: "Produits en ambiance + ancien/nouveau prix",
  },
];

function StyleThumb({ id }) {
  if (["prixchoc", "flash", "barre"].includes(id)) {
    return (
      <div className="style-thumb" aria-hidden>
        <img
          src={`/styles/${id}.jpg`}
          alt=""
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      </div>
    );
  }
  if (id === "studio") {
    return (
      <div className="style-thumb thumb-studio" aria-hidden>
        <div className="thumb-canvas">
          <span className="thumb-softlight" />
          <span className="thumb-item pump" />
          <span className="thumb-shadow" />
          <span className="thumb-caption-bar">Catalogue clean</span>
        </div>
      </div>
    );
  }
  if (id === "magasin") {
    return (
      <div className="style-thumb thumb-magasin" aria-hidden>
        <div className="thumb-canvas">
          <span className="thumb-aisle" />
          <span className="thumb-item pump light" />
          <span className="thumb-blur" />
          <span className="thumb-caption-bar dark">Scène réelle</span>
        </div>
      </div>
    );
  }
  if (id === "promo") {
    return (
      <div className="style-thumb thumb-promo" aria-hidden>
        <div className="thumb-canvas">
          <span className="thumb-brand">BRICODARI</span>
          <span className="thumb-offer">−20%</span>
          <span className="thumb-item pump light" />
          <span className="thumb-cta">Voir l’offre</span>
        </div>
      </div>
    );
  }
  return (
    <div className="style-thumb thumb-pack" aria-hidden>
      <div className="thumb-canvas">
        <span className="thumb-pack-title">PACK</span>
        <div className="thumb-pack-row">
          <span className="thumb-item mini" />
          <span className="thumb-item mini alt" />
          <span className="thumb-item mini" />
        </div>
        <span className="thumb-pack-price">2500 DT</span>
      </div>
    </div>
  );
}

function catalogProductLabel(brief, picked) {
  const name = (brief.product_name || picked?.name || "produit").trim();
  const brand = (picked?.brand || "").trim();
  const category = (picked?.category || "").trim();
  let slugLabel = "";
  const permalink = picked?.permalink || "";
  const m = permalink.match(/\/produit\/([^/?#]+)/i);
  if (m) {
    slugLabel = decodeURIComponent(m[1]).replace(/-/g, " ").trim();
  }
  // Ex: nom variation "200MM" → "pomme de douche rond chrome 200MM"
  const looksVariant =
    name.length <= 10 ||
    /^[\d.,\s]+(mm|cm|kw|cv|l|m)?$/i.test(name) ||
    /^\d/.test(name);
  const product =
    looksVariant && slugLabel
      ? `${slugLabel} taille/modèle ${name}`
      : slugLabel && slugLabel.toLowerCase() !== name.toLowerCase()
        ? `${name} (${slugLabel})`
        : name;
  return {
    product,
    brand,
    category,
    hasSitePhoto: Boolean(picked?.image_url),
  };
}

function buildVisualPrompt(styleId, brief, caption, basePrompt = "", picked = null) {
  const items = (brief.pack_items || "").trim();
  const isPack = brief.content_type === "pack";
  void basePrompt;
  void caption;

  if (isPack) {
    const title = brief.product_name || "Pack Bricodari";
    const subject = `Bricodari hardware pack "${title}" including ${items || "multiple catalog products"}`;
    if (styleId === "magasin") {
      return `${subject}, realistic store scene, photorealistic, no invented objects, no text overlays`;
    }
    return `${subject}, neat pack composition, photorealistic catalog products only, no text overlays`;
  }

  const meta = catalogProductLabel(brief, picked);
  const subject =
    `exact real product from Bricodari.tn catalog: ${meta.product}` +
    (meta.brand ? `, brand ${meta.brand}` : "") +
    (meta.category ? `, category ${meta.category}` : "") +
    `. Must look like the real hardware/plumbing product sold on the website, not a shoe, not abstract art, not a random gadget`;

  if (styleId === "magasin") {
    return `${subject}. Tunisian hardware store aisle, natural light, photorealistic, no text overlays`;
  }
  if (styleId === "promo") {
    return `${subject}. Clean navy/orange promo lighting, photorealistic product hero only, no text overlays, no fake logos`;
  }
  return `${subject}. Clean white studio catalog photo, softbox, photorealistic, no text overlays`;
}

function CreateView({ onSaved, initialBrief }) {
  const [step, setStep] = useState(1);
  const [brief, setBrief] = useState(() => {
    const seed = { ...EMPTY_BRIEF, ...(initialBrief || {}) };
    if (!seed.networks?.length && seed.network) seed.networks = [seed.network];
    if (!seed.networks?.length) seed.networks = ["instagram"];
    return seed;
  });
  const [previewNetwork, setPreviewNetwork] = useState(
    (initialBrief?.networks && initialBrief.networks[0]) || initialBrief?.network || "instagram"
  );
  const [variants, setVariants] = useState([]);
  const [selectedVariant, setSelectedVariant] = useState(0);
  const [images, setImages] = useState([]);
  const [selectedImages, setSelectedImages] = useState([]); // indices album (multi)
  const [caption, setCaption] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [imagePrompt, setImagePrompt] = useState("");
  const [visualStyle, setVisualStyle] = useState("prixchoc");
  const [showAdvancedPrompt, setShowAdvancedPrompt] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [modeHint, setModeHint] = useState("");
  const [savedId, setSavedId] = useState(null);
  const [pickedProduct, setPickedProduct] = useState(null);
  const [loadingSitePhoto, setLoadingSitePhoto] = useState(false);
  const [packImages, setPackImages] = useState([]);
  const [afficheNotes, setAfficheNotes] = useState("");
  const [blogTitle, setBlogTitle] = useState("");
  const [blogBody, setBlogBody] = useState("");
  const [blogTags, setBlogTags] = useState("");
  const [blogCommunity, setBlogCommunity] = useState("");
  const [blogSource, setBlogSource] = useState("");

  const wantsBlog = (brief.networks || []).some((n) => n === "tumblr" || n === "reddit");
  const blogReady = Boolean(blogTitle.trim() && blogBody.trim());

  useEffect(() => {
    if (!initialBrief) return;
    setBrief((b) => {
      const next = { ...b, ...initialBrief };
      if (!next.networks?.length && next.network) next.networks = [next.network];
      if (!next.networks?.length) next.networks = ["instagram"];
      return next;
    });
    setPreviewNetwork((initialBrief.networks && initialBrief.networks[0]) || initialBrief.network || "instagram");
  }, [initialBrief]);

  async function ensureSitePhoto(current = pickedProduct) {
    // Déjà OK
    if (current?.image_url) return current;

    setLoadingSitePhoto(true);
    try {
      let row = current;
      // Si pas de fiche sélectionnée : retrouver via le nom saisi
      if (!row?.id && brief.product_name?.trim()) {
        const found = await api(
          `/catalog/products?q=${encodeURIComponent(brief.product_name.trim())}&limit=5`
        );
        const want = brief.product_name.trim().toLowerCase();
        row =
          (found || []).find((p) => {
            const dn = (p.display_name || "").toLowerCase();
            const nm = (p.name || "").toLowerCase();
            return dn === want || nm === want;
          }) || (found || [])[0] || null;
        if (row) setPickedProduct(row);
      }
      if (!row?.id) return row;

      const media = await api(`/catalog/products/${row.id}/image`);
      if (media?.image_url) {
        const enriched = { ...row, image_url: media.image_url };
        setPickedProduct(enriched);
        return enriched;
      }
      return row;
    } catch {
      return current;
    } finally {
      setLoadingSitePhoto(false);
    }
  }

  // Dès qu’un produit catalogue est choisi / dès l’étape texte : charger la photo site
  useEffect(() => {
    if (brief.content_type === "pack") return undefined;
    if (pickedProduct?.image_url) return undefined;
    if (!pickedProduct?.id && !brief.product_name?.trim()) return undefined;
    let cancelled = false;
    (async () => {
      const enriched = await ensureSitePhoto(pickedProduct);
      if (cancelled || !enriched) return;
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedProduct?.id, brief.product_name, brief.content_type, step]);

  function updateBrief(key, value) {
    setBrief((b) => ({ ...b, [key]: value }));
  }

  function toggleNetwork(id) {
    setBrief((b) => {
      const current = b.networks || [];
      const has = current.includes(id);
      let next;
      if (has) {
        next = current.filter((n) => n !== id);
        if (!next.length) next = [id]; // au moins 1 réseau
      } else {
        next = [...current, id];
      }
      if (!next.includes(previewNetwork)) setPreviewNetwork(next[0]);
      return { ...b, networks: next };
    });
  }

  async function runCopy() {
    setBusy("copy");
    setError("");
    try {
      // Toujours récupérer la photo site avant l’étape suivante
      const catalogRow =
        brief.content_type === "pack" ? pickedProduct : await ensureSitePhoto(pickedProduct);

      const data = await api("/generate/copy", {
        method: "POST",
        body: JSON.stringify({
          ...brief,
          network: (brief.networks || [])[0] || "instagram",
          networks: brief.networks || ["instagram"],
        }),
      });
      const list = data.variants || [];
      setVariants(list);
      setSelectedVariant(0);
      const defaultStyle = brief.content_type === "pack" ? "flash" : "prixchoc";
      setVisualStyle(defaultStyle);
      setShowAdvancedPrompt(false);
      if (list[0]) {
        setCaption(list[0].caption || "");
        setHashtags(list[0].hashtags || "");
        setImagePrompt(
          buildVisualPrompt(defaultStyle, brief, list[0].caption || "", list[0].image_prompt || "", catalogRow)
        );
      } else {
        setImagePrompt(buildVisualPrompt(defaultStyle, brief, "", "", catalogRow));
      }
      setModeHint(
        catalogRow?.image_url
          ? "Photo site prête — on composera une affiche (pas un collage brut)"
          : "Choisissez le texte de la légende"
      );
      if (wantsBlog) {
        try {
          const draft = await ensureDraftPost(catalogRow, list[0]?.caption || "");
          const blog = await api(`/posts/${draft.id}/blog`, { method: "POST" });
          setBlogTitle(blog.blog_title || "");
          setBlogBody(blog.blog_body || "");
          setBlogTags(blog.blog_tags || "");
          setBlogCommunity(blog.blog_community || "");
          setBlogSource(blog.blog_body ? "ai" : "fallback");
        } catch (blogErr) {
          setBlogSource("fallback");
          setError(blogErr.message || "Le blog n’a pas pu être rédigé. Écrivez-le ici.");
        }
      }
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  // Cœur de l’outil : l’IA conçoit l’affiche (comme un graphiste) à partir de la photo du site
  async function createAfficheFromSitePhoto() {
    const isPack = brief.content_type === "pack";
    const photo = pickedProduct?.image_url || "";
    const refs = isPack ? packImages.slice(0, 10) : photo ? [photo] : [];
    setBusy("affiche");
    setError("");
    try {
      const style = visualStyle || (isPack ? "flash" : "prixchoc");
      const data = await api("/generate/affiche", {
        method: "POST",
        body: JSON.stringify({
          image_urls: refs,
          product_name: brief.product_name || pickedProduct?.display_name || pickedProduct?.name || "",
          offer_text: brief.offer_text || "",
          visual_style: style,
          format: brief.format || "feed",
          content_type: brief.content_type || "product",
          tone: brief.tone || "promo",
          pack_items: brief.pack_items || "",
          instructions: afficheNotes || "",
          batch_size: 3,
        }),
      });
      const list = data.images || [];
      if (!list.length) throw new Error("Affiche non générée");
      setImages(list);
      setSelectedImages([0]);
      setModeHint(
        data.mode === "template-fallback"
          ? data.message
          : `${list.length} propositions d’affiche conçues par l’IA — choisissez la meilleure`
      );
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function runImages() {
    setBusy("image");
    setError("");
    try {
      const data = await api("/generate/image", {
        method: "POST",
        body: JSON.stringify({
          prompt: imagePrompt || buildVisualPrompt(visualStyle, brief, caption, "", pickedProduct),
          format: brief.format,
          batch_size: 4,
          content_type: brief.content_type || "product",
          visual_style: visualStyle || "studio",
        }),
      });
      const generated = data.images || [];
      setImages(generated);
      setSelectedImages(generated.length ? [0] : []);
      setModeHint(
        pickedProduct?.image_url
          ? "Variantes IA — le produit peut être approximatif. Préférez « Créer l’affiche » avec la photo site."
          : "Pas de photo site : l’IA approxime — préférez un produit avec fiche web"
      );
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  function goNext() {
    if (busy) return;
    if (
      step === 1 &&
      brief.product_name.trim() &&
      (brief.content_type !== "pack" || (brief.pack_items || "").trim() || brief.offer_text.trim())
    ) {
      runCopy();
    }
    else if (step === 2 && (caption.trim() || variants.length)) {
      if (wantsBlog && !blogReady) {
        setError("Complétez le titre et le texte du blog avant le visuel.");
        return;
      }
      setStep(3);
    }
    else if (step === 3 && !selectedImages.length) createAfficheFromSitePhoto();
    else if (step === 3 && selectedImages.length) setStep(4);
    else if (step === 4 && selectedImages.length) persist(false);
  }

  useEffect(() => {
    function onKey(e) {
      if (e.key !== "Enter" || busy) return;
      const tag = (e.target?.tagName || "").toLowerCase();
      const inTextarea = tag === "textarea";
      if (inTextarea && !(e.ctrlKey || e.metaKey)) return;
      if (e.target?.closest?.(".product-picker.is-open")) return;
      e.preventDefault();
      goNext();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, step, brief.product_name, caption, variants.length, selectedImages.length, imagePrompt, hashtags, wantsBlog, blogReady]);

  async function ensureDraftPost(catalogRow, captionText) {
    const networks = brief.networks?.length ? brief.networks : ["instagram"];
    const site =
      brief.content_type !== "pack" && catalogRow?.permalink
        ? catalogRow.permalink
        : "https://bricodari.tn";
    const payload = {
      product_name: String(brief.product_name || ""),
      offer_text: String(brief.offer_text || ""),
      tone: String(brief.tone || "promo"),
      format: brief.format || "feed",
      networks,
      network: networks.join(","),
      title: String(brief.product_name || "Affiche"),
      caption: String(captionText || ""),
      site_url: site,
    };
    if (savedId) {
      return api(`/posts/${savedId}`, { method: "PATCH", body: JSON.stringify(payload) });
    }
    const created = await api("/posts", { method: "POST", body: JSON.stringify({ ...payload, status: "draft" }) });
    setSavedId(created.id);
    return created;
  }

  async function persist(andSubmit = false) {
    setBusy("save");
    setError("");
    try {
      const networks = brief.networks?.length ? brief.networks : ["instagram"];
      const albumUrls = selectedImages
        .map((i) => {
          const item = images[i];
          if (!item) return "";
          if (typeof item === "string") return item;
          return item.url || "";
        })
        .map((u) => String(u || "").trim())
        .filter((u) => u.startsWith("http") || u.startsWith("/"));
      const payload = {
        product_name: String(brief.product_name || ""),
        offer_text: String(brief.offer_text || ""),
        tone: String(brief.tone || "promo"),
        format: brief.format || "feed",
        networks,
        network: networks.join(","),
        title: String(brief.product_name || "Affiche"),
        status: andSubmit ? "in_review" : "draft",
        caption: String(caption || ""),
        hashtags: String(hashtags || ""),
        image_prompt: String(imagePrompt || ""),
        image_url: albumUrls[0] || null,
        image_urls: albumUrls,
      };
      // Lien vers la fiche produit du site (sinon la page d'accueil par défaut côté serveur)
      if (brief.content_type !== "pack" && pickedProduct?.permalink) {
        payload.site_url = pickedProduct.permalink;
      }
      if (wantsBlog) {
        payload.blog_title = blogTitle.trim();
        payload.blog_body = blogBody.trim();
        payload.blog_tags = blogTags.trim();
        payload.blog_community = blogCommunity.trim();
      }
      let post;
      if (savedId) {
        post = await api(`/posts/${savedId}`, { method: "PATCH", body: JSON.stringify(payload) });
        if (andSubmit) {
          post = await api(`/posts/${savedId}/transition`, {
            method: "POST",
            body: JSON.stringify({ action: "submit" }),
          });
        }
      } else {
        post = await api("/posts", { method: "POST", body: JSON.stringify(payload) });
        setSavedId(post.id);
      }
      onSaved?.(post, andSubmit ? "pipeline" : "pipeline");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="wizard-shell">
      <div className="topbar">
        <div>
          <h1>Composer</h1>
          <p>Produit et réseaux → textes → visuel → relecture · <kbd>Entrée</kbd> pour avancer</p>
        </div>
      </div>

      <div className="wizard-steps">
        {[[1, "Quoi et où"], [2, "Textes"], [3, "Visuel"], [4, "Relire et envoyer"]].map(([n, label]) => (
          <button
            key={n}
            type="button"
            className={`step-pill ${step === n ? "on" : step > n ? "done" : ""}`}
            onClick={() => step > n && setStep(n)}
          >
            {n}. {label}
          </button>
        ))}
      </div>

      {modeHint && !busy ? <div className="hint"><span className="dot-live" />{modeHint}</div> : null}
      {error ? <div className="error">{error}</div> : null}
      {busy ? <GenProgress busy={busy} /> : null}

      <div className="wizard">
        <div className="panel">
          {step === 1 && (
            <div className="form-grid">
              <div className="field">
                <label>Type d’affiche</label>
                <div className="chip-row">
                  {[
                    ["product", "1 produit"],
                    ["pack", "Pack / offre flash"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`chip ${brief.content_type === id ? "on" : ""}`}
                      onClick={() => updateBrief("content_type", id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <small style={{ color: "var(--muted)", display: "block", marginTop: 6 }}>
                  {brief.content_type === "pack"
                    ? "Titre + produits du catalogue + quantités + prix du pack"
                    : "Une fiche catalogue = une affiche produit"}
                </small>
              </div>

              {brief.content_type === "pack" ? (
                <div className="pack-composer">
                  <div className="pack-composer-banner">
                    <strong>Offre flash</strong>
                    <span>Titre · composition · prix pack</span>
                  </div>
                  <div className="field">
                    <label>Titre du pack</label>
                    <input
                      className="pack-title-input"
                      placeholder="PACK CHAUFFAGE CENTRAL"
                      value={brief.product_name}
                      onChange={(e) => updateBrief("product_name", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Contenu du pack</label>
                    <PackItemsEditor
                      value={brief.pack_items || ""}
                      onChange={(text) => updateBrief("pack_items", text)}
                      onImages={setPackImages}
                    />
                  </div>
                  <div className="field pack-price-field">
                    <label>Prix du pack</label>
                    <div className="pack-price-shell">
                      <span>DT</span>
                      <input
                        placeholder="2500"
                        value={brief.offer_text}
                        onChange={(e) => updateBrief("offer_text", e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="field">
                    <label>Produit</label>
                    <ProductPicker
                      value={brief.product_name}
                      selected={pickedProduct}
                      onChange={(name) => {
                        updateBrief("product_name", name);
                        if (!name) setPickedProduct(null);
                      }}
                      onPick={async (row) => {
                        if (!row) {
                          setPickedProduct(null);
                          return;
                        }
                        const label = row.display_name || row.name || "";
                        setPickedProduct(row);
                        if (label) updateBrief("product_name", label);
                        if (!brief.offer_text?.trim() && row.display_price != null) {
                          updateBrief("offer_text", `${row.display_price} ${row.currency || "TND"}`);
                        }
                        // Charger la vraie photo catalogue du site
                        if (row.id && !row.image_url) {
                          try {
                            const media = await api(`/catalog/products/${row.id}/image`);
                            if (media?.image_url) {
                              setPickedProduct({ ...row, image_url: media.image_url });
                            }
                          } catch {
                            /* ignore */
                          }
                        }
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>Offre</label>
                    <input
                      placeholder="−20 % ce week-end"
                      value={brief.offer_text}
                      onChange={(e) => updateBrief("offer_text", e.target.value)}
                    />
                  </div>
                </>
              )}
              <div className="field">
                <label>Ton</label>
                <div className="chip-row">
                  {[["promo", "Promo"], ["pro", "Pro"], ["fun", "Fun"], ["urgence", "Urgence"]].map(([id, label]) => (
                    <button key={id} type="button" className={`chip ${brief.tone === id ? "on" : ""}`} onClick={() => updateBrief("tone", id)}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>Réseaux</label>
                <div className="chip-row">
                  {NETWORK_OPTIONS.map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      className={`chip ${(brief.networks || []).includes(id) ? "on" : ""}`}
                      onClick={() => toggleNetwork(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <small style={{ color: "var(--muted)", display: "block", marginTop: 6 }}>
                  {(brief.networks || []).length} réseau{(brief.networks || []).length > 1 ? "x" : ""}
                  {wantsBlog
                    ? " · cette publication aura une affiche et un texte long (Tumblr ou Reddit)"
                    : " · affiche et légende"}
                </small>
              </div>
              <div className="field">
                <label>Format</label>
                <div className="chip-row">
                  {[["feed", "Feed 1:1"], ["story", "Story 9:16"], ["landscape", "Paysage 16:9"]].map(([id, label]) => (
                    <button key={id} type="button" className={`chip ${brief.format === id ? "on" : ""}`} onClick={() => updateBrief("format", id)}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="btn-row">
                <button
                  className="btn btn-primary"
                  disabled={
                    busy ||
                    !brief.product_name.trim() ||
                    (brief.content_type === "pack" && !(brief.pack_items || "").trim())
                  }
                  onClick={runCopy}
                >
                  {busy === "copy" ? "Génération…" : "Textes →"}
                </button>
                <span className="shortcut-hint">Entrée</span>
              </div>
            </div>
          )}

          {step === 2 && (
            <>
              {!variants.length && !busy ? (
                <div className="empty-inline">
                  <strong>Pas encore de textes</strong>
                  <span>Revenez au brief ou relancez la génération.</span>
                </div>
              ) : null}
              <div className="step-guide">
                <strong>Choisissez la légende</strong>
                <span>Le texte court qui accompagne l’affiche sur les réseaux sociaux</span>
              </div>
              <div className="variant-list">
                {variants.map((v, i) => (
                  <div
                    key={i}
                    className={`variant ${selectedVariant === i ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedVariant(i);
                      setCaption(v.caption || "");
                      setHashtags(v.hashtags || "");
                      setImagePrompt(
                        buildVisualPrompt(
                          visualStyle,
                          brief,
                          v.caption || "",
                          v.image_prompt || "",
                          pickedProduct
                        )
                      );
                    }}
                  >
                    <p>{v.caption}</p>
                    <small>{v.hashtags}</small>
                  </div>
                ))}
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>Texte du post</label>
                  <textarea value={caption} onChange={(e) => setCaption(e.target.value)} />
                </div>
                <div className="field">
                  <label>Hashtags</label>
                  <input value={hashtags} onChange={(e) => setHashtags(e.target.value)} />
                </div>
                {wantsBlog ? (
                  <div className="composer-blog">
                    <div className="step-guide">
                      <strong>Texte long du blog</strong>
                      <span>
                        Pour Tumblr et Reddit. Ce n’est pas la légende Instagram.
                        {blogSource === "fallback" ? " Brouillon de secours : relisez-le." : ""}
                      </span>
                    </div>
                    <div className="field">
                      <label>Titre</label>
                      <input value={blogTitle} onChange={(e) => setBlogTitle(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Texte long</label>
                      <textarea rows={8} value={blogBody} onChange={(e) => setBlogBody(e.target.value)} />
                    </div>
                    <div className="field">
                      <label>Tags</label>
                      <input value={blogTags} onChange={(e) => setBlogTags(e.target.value)} placeholder="climatiseur, bricolage, Tunisie" />
                    </div>
                    {(brief.networks || []).includes("reddit") ? (
                      <div className="field">
                        <label>Communauté Reddit</label>
                        <input
                          value={blogCommunity}
                          onChange={(e) => setBlogCommunity(e.target.value)}
                          placeholder="ex. r/Tunisie"
                        />
                      </div>
                    ) : null}
                    <p className="drawer-net-hint">
                      Lien du site :{" "}
                      {brief.content_type !== "pack" && pickedProduct?.permalink
                        ? pickedProduct.permalink
                        : "https://bricodari.tn"}
                    </p>
                  </div>
                ) : null}
                <div className="btn-row">
                  <button className="btn" onClick={() => setStep(1)}>Retour</button>
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={busy || !caption.trim() || (wantsBlog && !blogReady)}
                    onClick={() => {
                      setError("");
                      setStep(3);
                    }}
                  >
                    Visuel →
                  </button>
                  <span className="shortcut-hint">Entrée</span>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="step-guide">
                <strong>Choisissez le style, puis créez l’affiche</strong>
                <span>L’IA s’appuie sur la photo du site quand elle est disponible</span>
              </div>
              <div className="style-cards">
                {VISUAL_STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`style-card ${visualStyle === s.id ? "on" : ""}`}
                    onClick={() => {
                      setVisualStyle(s.id);
                      setImagePrompt(buildVisualPrompt(s.id, brief, caption, "", pickedProduct));
                    }}
                  >
                    <StyleThumb id={s.id} />
                    <div className="style-card-meta">
                      <strong>{s.label}</strong>
                      <span>{s.desc}</span>
                    </div>
                    <span className={`style-check ${visualStyle === s.id ? "on" : ""}`} aria-hidden>
                      {visualStyle === s.id ? "✓" : ""}
                    </span>
                  </button>
                ))}
              </div>
              {loadingSitePhoto ? (
                <div className="site-photo-banner warn">
                  <div>
                    <strong>Chargement de la photo site…</strong>
                    <span>Récupération depuis bricodari.tn</span>
                  </div>
                </div>
              ) : pickedProduct?.image_url ? (
                <div className="site-photo-banner">
                  <img src={pickedProduct.image_url} alt="" />
                  <div>
                    <strong>Photo officielle du site trouvée</strong>
                    <span>L’IA s’en sert comme référence pour concevoir l’affiche (produit fidèle)</span>
                  </div>
                </div>
              ) : (
                <div className="site-photo-banner warn">
                  <div>
                    <strong>Pas de photo site</strong>
                    <span>Resélectionnez le produit dans la liste catalogue (pas seulement le nom tapé)</span>
                    <button
                      type="button"
                      className="btn btn-soft"
                      style={{ marginTop: 8 }}
                      disabled={loadingSitePhoto || !brief.product_name.trim()}
                      onClick={() => ensureSitePhoto(pickedProduct)}
                    >
                      Recharger la photo site
                    </button>
                  </div>
                </div>
              )}
              <div className="field" style={{ marginTop: 14 }}>
                <label>Votre consigne pour l’affiche (optionnel)</label>
                <textarea
                  value={afficheNotes}
                  onChange={(e) => setAfficheNotes(e.target.value)}
                  rows={3}
                  placeholder="Ex : mets le mot PROMO en haut, ajoute « Stock limité »…"
                />
              </div>
              <div className="btn-row" style={{ marginBottom: 12 }}>
                <button className="btn" type="button" onClick={() => setStep(2)}>Retour</button>
                <button
                  className="btn btn-primary"
                  type="button"
                  disabled={busy}
                  onClick={createAfficheFromSitePhoto}
                >
                  {busy === "affiche" ? "L’IA conçoit vos affiches… (≈1 min)" : images.length ? "Nouvelles propositions" : "Créer les affiches"}
                </button>
              </div>
              <div className="form-grid" style={{ marginBottom: 12 }}>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>
                  {images.length
                    ? `${selectedImages.length}/${images.length} sélectionné${selectedImages.length > 1 ? "s" : ""} · album possible`
                    : "Aucun visuel"}
                </p>
                <div className="btn-row">
                  <button
                    className="btn btn-soft"
                    type="button"
                    disabled={busy}
                    onClick={createAfficheFromSitePhoto}
                  >
                    {busy === "affiche" ? "Nouvelles affiches…" : "Nouvelles propositions"}
                  </button>
                  <button
                    className="btn"
                    type="button"
                    disabled={!images.length}
                    onClick={() => setSelectedImages(images.map((_, i) => i))}
                  >
                    Tout
                  </button>
                </div>
              </div>
              {!images.length && !busy ? (
                <div className="empty-inline">
                  <strong>Aucun visuel</strong>
                  <span>Relancez la génération pour obtenir 4 styles.</span>
                </div>
              ) : null}
              <div className="image-grid">
                {images.map((img, i) => {
                  const on = selectedImages.includes(i);
                  const order = on ? selectedImages.indexOf(i) + 1 : null;
                  return (
                    <div
                      key={`${img.url}-${i}`}
                      className={`image-opt ${on ? "selected" : ""}`}
                      onClick={() => {
                        setSelectedImages((prev) => {
                          if (prev.includes(i)) {
                            const next = prev.filter((x) => x !== i);
                            return next.length ? next : prev; // au moins 1
                          }
                          return [...prev, i];
                        });
                      }}
                    >
                      <img src={img.url} alt={img.style || `Variante ${i + 1}`} />
                      <span className="badge" style={{ position: "absolute", left: 8, top: 8 }}>
                        {img.style || i + 1}
                      </span>
                      {on ? <span className="check">{order || "✓"}</span> : null}
                    </div>
                  );
                })}
              </div>
              <div className="btn-row">
                <button
                  className="btn btn-primary"
                  type="button"
                  disabled={busy || !selectedImages.length}
                  onClick={() => setStep(4)}
                >
                  Relire →
                </button>
              </div>
            </>
          )}

          {step === 4 && (
            <div className="composer-review">
              <div className="step-guide">
                <strong>Relisez avant d’envoyer</strong>
                <span>Affiche, légende{wantsBlog ? ", blog et lien du site" : ""}</span>
              </div>
              {selectedImages[0] != null && images[selectedImages[0]] ? (
                <img
                  className="composer-review-img"
                  src={typeof images[selectedImages[0]] === "string" ? images[selectedImages[0]] : images[selectedImages[0]].url}
                  alt=""
                />
              ) : null}
              <p><strong>Réseaux :</strong> {(brief.networks || []).join(", ")}</p>
              <p className="drawer-caption">{caption || "Aucune légende"}</p>
              {wantsBlog ? (
                <div className="composer-blog">
                  <p><strong>{blogTitle || "Titre du blog manquant"}</strong></p>
                  <p className="drawer-caption">{blogBody || "Texte long manquant"}</p>
                  <p className="drawer-net-hint">
                    {brief.content_type !== "pack" && pickedProduct?.permalink
                      ? pickedProduct.permalink
                      : "https://bricodari.tn"}
                  </p>
                </div>
              ) : null}
              <div className="btn-row">
                <button className="btn" type="button" onClick={() => setStep(3)}>Retour</button>
                <button className="btn" disabled={busy || !selectedImages.length} onClick={() => persist(false)}>
                  {busy === "save" ? "…" : "Enregistrer en brouillon"}
                </button>
                <button
                  className="btn btn-primary"
                  disabled={busy || !selectedImages.length || (wantsBlog && !blogReady)}
                  onClick={() => persist(true)}
                >
                  Envoyer en validation
                </button>
                <span className="shortcut-hint">Entrée = brouillon</span>
              </div>
            </div>
          )}
        </div>

        <div className="panel preview-card">
          <h3>Aperçu</h3>
          <div className="network-tabs">
            {(brief.networks?.length ? brief.networks : ["instagram"]).map((n) => (
              <button
                key={n}
                type="button"
                className={previewNetwork === n ? "on" : ""}
                onClick={() => setPreviewNetwork(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <PhonePreview
            network={previewNetwork}
            format={brief.format}
            caption={caption}
            hashtags={hashtags}
            imageUrl={images[selectedImages[0]]?.url}
            imageUrls={selectedImages.map((i) => images[i]?.url).filter(Boolean)}
          />
        </div>
      </div>
    </div>
  );
}

function PipelineView({ posts, onOpen }) {
  const rejected = posts.filter((p) => p.status === "rejected");
  return (
    <>
      <div className="topbar">
        <div>
          <h1>Pipeline</h1>
          <p>Suivi des publications jusqu’à la diffusion</p>
        </div>
      </div>
      <div className="pipeline-legend">
        <strong>Étapes</strong>
        <span>Composer</span>
        <span>Brouillon</span>
        <span>Validation</span>
        <span>Approuvé</span>
        <span>Planifié</span>
        <span>Publié</span>
        {rejected.length ? <span style={{ color: "var(--danger)" }}>{rejected.length} à retravailler</span> : null}
      </div>
      {rejected.length ? (
        <div className="panel" style={{ marginBottom: 14, padding: 10 }}>
          <div className="section-head" style={{ padding: "4px 6px 8px" }}>
            <h2>À retravailler</h2>
          </div>
          {rejected.map((p) => (
            <button key={p.id} type="button" className="queue-item" onClick={() => onOpen(p)}>
              {p.image_url ? <img src={p.image_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover" }} /> : <div className="feed-ph" />}
              <div>
                <strong>{p.title || p.product_name}</strong>
                <small style={{ color: "var(--muted)" }}>{p.rejection_reason || "Corrections demandées"}</small>
              </div>
              <span className="badge rejected">À retravailler</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="board">
        {PIPELINE.map((col) => {
          const items = posts.filter((p) => p.status === col.id);
          return (
            <div className="column" key={col.id}>
              <div className="column-head">
                <h3>{col.label}</h3>
                <span className="count">{items.length}</span>
              </div>
              <div className="column-body">
                {items.map((p) => (
                  <button key={p.id} type="button" className="card-post" onClick={() => onOpen(p)}>
                    <div className="thumb-row">
                      {p.image_url ? <img src={p.image_url} alt="" /> : <div className="ph" />}
                      <div>
                        <strong>{p.title || p.product_name}</strong>
                        <small>{postNetworks(p).join(" · ")} · {p.format}</small>
                      </div>
                    </div>
                    <div className="meta">
                      <span className={`badge ${p.status}`}>{statusLabel(p.status)}</span>
                      <small>{new Date(p.updated_at).toLocaleDateString("fr-FR")}</small>
                    </div>
                  </button>
                ))}
                {!items.length ? (
                  <div className="empty-inline column-empty">
                    <strong>Colonne vide</strong>
                    <span>Rien ici pour l’instant</span>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function inDay(raw, start, end) {
  if (!raw) return false;
  const t = new Date(raw).getTime();
  return t >= start.getTime() && t < end.getTime();
}

function NetworkStatusLine({ post }) {
  const groups = groupDeliveriesByNetwork(post.deliveries || []);
  if (!groups.length) {
    return <small className="dash-net-empty">Statut par réseau dès que la date est choisie</small>;
  }
  return (
    <div className="dash-net-line">
      {groups.map((g) => (
        <span key={g.network} className={`dash-net-chip ${g.status}`}>
          {networkLabelFr(g.network)} · {g.label}
          {g.urls[0] ? (
            <a href={g.urls[0]} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
              Voir le post
            </a>
          ) : null}
        </span>
      ))}
    </div>
  );
}

function HomeView({ posts, user, onCreate, onChat, onOpenTemplate, onGo, onOpen }) {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfDay = new Date(startOfDay.getTime() + 86400000);
  const endOfWeek = new Date(startOfDay.getTime() + 7 * 86400000);

  const review = posts.filter((p) => p.status === "in_review");
  const failedPosts = posts.filter((p) => (p.deliveries || []).some((d) => d.status === "failed"));
  const today = posts
    .filter((p) => inDay(p.scheduled_at, startOfDay, endOfDay) || inDay(p.published_at, startOfDay, endOfDay))
    .sort((a, b) => new Date(a.scheduled_at || a.published_at) - new Date(b.scheduled_at || b.published_at));
  const thisWeek = posts
    .filter((p) => p.status === "scheduled" && p.scheduled_at && inDay(p.scheduled_at, startOfDay, endOfWeek))
    .sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at));
  const recent = [...posts]
    .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0))
    .slice(0, 6);

  const firstName = user?.full_name?.split(" ")[0] || "";
  const headline = failedPosts.length
    ? `${failedPosts.length} échec${failedPosts.length > 1 ? "s" : ""} à regarder`
    : today.length
      ? `${today.length} publication${today.length > 1 ? "s" : ""} aujourd’hui`
      : review.length
        ? `${review.length} contenu${review.length > 1 ? "s" : ""} à valider`
        : "Rien d’urgent ce matin";

  const kpis = [
    { id: "fail", label: "Échecs", value: failedPosts.length, hint: "Raison et réseau", go: "posts", tone: failedPosts.length ? "warn" : "" },
    { id: "today", label: "Aujourd’hui", value: today.length, hint: "Prévues ou sorties", go: "calendar", tone: today.length ? "info" : "" },
    { id: "review", label: "À valider", value: review.length, hint: "Approuver et dater", go: "pipeline", tone: review.length ? "accent" : "" },
  ];

  return (
    <>
      <section className="home-hero dash-hero">
        <div className="dash-hero-main">
          <p className="dash-kicker">Tableau de bord du matin</p>
          <h1>Bonjour{firstName ? ` ${firstName}` : ""}</h1>
          <p className="dash-lead">{headline}. D’abord les échecs, les publications du jour, puis ce qui attend une validation.</p>
          <div className="actions">
            <button className="btn btn-primary" type="button" onClick={onCreate}>
              <Icon name="plus" /> Composer
            </button>
            <button className="btn" type="button" onClick={() => onGo("pipeline")}>À valider</button>
          </div>
        </div>
      </section>

      <div className="kpi-row dash-kpi-row dash-morning-kpis">
        {kpis.map((k) => (
          <button
            type="button"
            className={`panel kpi dash-kpi ${k.tone}`}
            key={k.id}
            onClick={() => onGo(k.go)}
          >
            <span>{k.label}</span>
            <strong>{k.value}</strong>
            <em>{k.hint}</em>
          </button>
        ))}
      </div>

      <div className="dash-morning">
        <div className="panel">
          <div className="section-head">
            <h2>Échecs</h2>
            <span className="count">{failedPosts.length}</span>
          </div>
          <div className="feed-list dash-priority">
            {!failedPosts.length ? (
              <div className="empty-inline" style={{ padding: "18px" }}>
                <strong>Aucun échec</strong>
                <span>Les envois du moment n’ont pas échoué.</span>
              </div>
            ) : (
              failedPosts.map((p) => {
                const reasons = groupDeliveriesByNetwork(p.deliveries || [])
                  .filter((g) => g.status === "failed")
                  .flatMap((g) => g.reasons.map((r) => `${networkLabelFr(g.network)} : ${r}`));
                return (
                  <button key={p.id} type="button" className="queue-item dash-fail-item" onClick={() => onOpen(p)}>
                    {p.image_url ? (
                      <img src={p.image_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover" }} />
                    ) : (
                      <div className="feed-ph" />
                    )}
                    <div>
                      <strong>{p.title || p.product_name}</strong>
                      <NetworkStatusLine post={p} />
                      {reasons[0] ? <small className="dash-reason">{reasons[0]}</small> : null}
                    </div>
                    <span className="badge rejected">Échec</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="panel">
          <div className="section-head">
            <h2>Publications du jour</h2>
            <button type="button" onClick={() => onGo("calendar")}>Calendrier</button>
          </div>
          <div className="feed-list dash-priority">
            {!today.length ? (
              <div className="empty-inline" style={{ padding: "18px" }}>
                <strong>Rien aujourd’hui</strong>
                <span>Aucune publication prévue ou sortie ce jour.</span>
              </div>
            ) : (
              today.map((p) => (
                <button key={p.id} type="button" className="queue-item" onClick={() => onOpen(p)}>
                  {p.image_url ? (
                    <img src={p.image_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover" }} />
                  ) : (
                    <div className="feed-ph" />
                  )}
                  <div>
                    <strong>{p.title || p.product_name}</strong>
                    <small style={{ color: "var(--muted)" }}>
                      {(p.published_at || p.scheduled_at)
                        ? new Date(p.published_at || p.scheduled_at).toLocaleString("fr-FR", { hour: "2-digit", minute: "2-digit" })
                        : ""}
                    </small>
                    <NetworkStatusLine post={p} />
                  </div>
                  <span className={`badge ${p.status}`}>{statusLabel(p.status)}</span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="panel">
          <div className="section-head">
            <h2>À valider</h2>
            <button type="button" onClick={() => onGo("pipeline")}>Pipeline</button>
          </div>
          <div className="feed-list dash-priority">
            {!review.length ? (
              <div className="empty-inline" style={{ padding: "18px" }}>
                <strong>Rien à valider</strong>
                <span>Aucun contenu n’attend le responsable.</span>
              </div>
            ) : (
              review.map((p) => (
                <button key={p.id} type="button" className="queue-item" onClick={() => onOpen(p)}>
                  {p.image_url ? (
                    <img src={p.image_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover" }} />
                  ) : (
                    <div className="feed-ph" />
                  )}
                  <div>
                    <strong>{p.title || p.product_name}</strong>
                    <small style={{ color: "var(--muted)" }}>
                      {postNetworks(p).map(networkLabel).join(" · ")}
                      {p.submitted_at ? ` · ${new Date(p.submitted_at).toLocaleString("fr-FR")}` : ""}
                    </small>
                  </div>
                  <span className="badge in_review">À valider</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="home-grid dash-grid-bottom">
        <div className="panel">
          <div className="section-head">
            <h2>7 prochains jours</h2>
            <button type="button" onClick={() => onGo("calendar")}>Voir</button>
          </div>
          <div className="feed-list dash-week">
            {!thisWeek.length ? (
              <div className="empty-inline" style={{ padding: "18px" }}>
                <strong>Rien de plus cette semaine</strong>
                <span>Les prochaines dates apparaîtront ici.</span>
              </div>
            ) : (
              thisWeek.slice(0, 7).map((p) => {
                const net = postNetworks(p)[0];
                return (
                  <button key={p.id} type="button" className="dash-week-row" onClick={() => onOpen(p)}>
                    <span className="cal-dot" style={{ background: NET_COLORS[net] || "#94a3b8" }} />
                    <div>
                      <strong>{p.title || p.product_name}</strong>
                      <small>
                        {networkLabel(net)} ·{" "}
                        {new Date(p.scheduled_at).toLocaleString("fr-FR", {
                          weekday: "short",
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </small>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="panel">
          <div className="section-head">
            <h2>Récents</h2>
            <button type="button" onClick={() => onGo("posts")}>Tout voir</button>
          </div>
          <div className="feed-list dash-recent">
            {!recent.length ? (
              <div className="empty-inline" style={{ padding: "18px" }}>
                <strong>Aucune publication</strong>
                <span>Lancez Composer pour la première affiche</span>
              </div>
            ) : (
              recent.map((p) => (
                <button key={p.id} type="button" className="queue-item" onClick={() => onOpen(p)}>
                  {p.image_url ? (
                    <img src={p.image_url} alt="" style={{ width: 44, height: 44, borderRadius: 9, objectFit: "cover" }} />
                  ) : (
                    <div className="feed-ph" style={{ width: 44, height: 44 }} />
                  )}
                  <div>
                    <strong>{p.title || p.product_name}</strong>
                    <small style={{ color: "var(--muted)" }}>
                      {statusLabel(p.status)} · {new Date(p.updated_at).toLocaleDateString("fr-FR")}
                    </small>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function EditPostModal({ post, onClose, onSaved }) {
  const [f, setF] = useState({
    title: post.title || "",
    product_name: post.product_name || "",
    offer_text: post.offer_text || "",
    format: post.format || "feed",
    networks: postNetworks(post),
    caption: post.caption || "",
    hashtags: post.hashtags || "",
    blog_title: post.blog_title || "",
    blog_body: post.blog_body || "",
    blog_tags: post.blog_tags || "",
    blog_community: post.blog_community || "",
    site_url: post.site_url || "https://bricodari.tn",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const toggleNet = (n) =>
    set("networks", f.networks.includes(n) ? f.networks.filter((x) => x !== n) : [...f.networks, n]);

  async function save() {
    setBusy(true);
    setError("");
    try {
      const updated = await api(`/posts/${post.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: f.title.trim() || f.product_name.trim() || "Affiche",
          product_name: f.product_name.trim(),
          offer_text: f.offer_text.trim(),
          format: f.format,
          networks: f.networks.length ? f.networks : ["instagram"],
          caption: f.caption.trim(),
          hashtags: f.hashtags.trim(),
          blog_title: f.blog_title.trim(),
          blog_body: f.blog_body.trim(),
          blog_tags: f.blog_tags.trim(),
          blog_community: f.blog_community.trim(),
          site_url: f.site_url.trim(),
        }),
      });
      onSaved(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <h3>Modifier la publication</h3>
        <p>Le visuel reste inchangé — pour le refaire, utilisez le Chat ou Composer.</p>
        <div className="field">
          <label>Titre</label>
          <input value={f.title} onChange={(e) => set("title", e.target.value)} />
        </div>
        <div className="field-row">
          <div className="field">
            <label>Produit</label>
            <input value={f.product_name} onChange={(e) => set("product_name", e.target.value)} />
          </div>
          <div className="field">
            <label>Prix / offre</label>
            <input value={f.offer_text} onChange={(e) => set("offer_text", e.target.value)} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label>Format</label>
            <select value={f.format} onChange={(e) => set("format", e.target.value)}>
              <option value="feed">Carré / feed</option>
              <option value="story">Story 9:16</option>
              <option value="landscape">Paysage 16:9</option>
              <option value="reel">Reel</option>
            </select>
          </div>
          <div className="field">
            <label>Réseaux</label>
            <div className="chip-row">
              {NETWORK_OPTIONS.map((n) => (
                <button key={n.id} type="button" className={`chip ${f.networks.includes(n.id) ? "on" : ""}`} onClick={() => toggleNet(n.id)}>
                  {n.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="field">
          <label>Légende</label>
          <textarea value={f.caption} onChange={(e) => set("caption", e.target.value)} rows={5} />
        </div>
        <div className="field">
          <label>Hashtags</label>
          <input value={f.hashtags} onChange={(e) => set("hashtags", e.target.value)} placeholder="#Bricodari #Promo" />
        </div>
        <div className="field">
          <label>Titre blog (Tumblr / Reddit)</label>
          <input value={f.blog_title} onChange={(e) => set("blog_title", e.target.value)} placeholder="Titre de l’article" />
        </div>
        <div className="field">
          <label>Texte long</label>
          <textarea value={f.blog_body} onChange={(e) => set("blog_body", e.target.value)} rows={6} placeholder="Article Tumblr ou publication Reddit…" />
        </div>
        <div className="field-row">
          <div className="field">
            <label>Tags</label>
            <input value={f.blog_tags} onChange={(e) => set("blog_tags", e.target.value)} placeholder="Bricodari, bricolage, Tunisie" />
          </div>
          <div className="field">
            <label>Communauté / blog</label>
            <input value={f.blog_community} onChange={(e) => set("blog_community", e.target.value)} placeholder="r/… ou blog Tumblr" />
          </div>
        </div>
        <div className="field">
          <label>Lien vers le site</label>
          <input value={f.site_url} onChange={(e) => set("site_url", e.target.value)} placeholder="https://bricodari.tn/…" />
        </div>
        {error ? <div className="error">{error}</div> : null}
        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="btn" type="button" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" type="button" disabled={busy} onClick={save}>
            {busy ? "Enregistrement…" : "Enregistrer les modifications"}
          </button>
        </div>
      </div>
    </div>
  );
}

function PostsView({ posts, onRefresh, filter, setFilter, onOpen, isAdmin, onDeleted, onDuplicated, onSaved }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState([]);
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState("");

  const q = query.trim().toLowerCase();
  const filtered = posts
    .filter((p) => filter === "all" || p.status === filter)
    .filter((p) => !q || `${p.title} ${p.product_name} ${p.caption}`.toLowerCase().includes(q));
  const deletable = (p) => p.status !== "published" || isAdmin;
  const pickedRows = filtered.filter((p) => picked.includes(p.id));
  const allOn = filtered.length > 0 && filtered.every((p) => picked.includes(p.id));

  const toggle = (id) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  async function removeOne(p) {
    if (!window.confirm(`Supprimer « ${p.title || p.product_name} » ? Cette action est définitive.`)) return;
    setBusyId(p.id);
    setMsg("");
    try {
      await api(`/posts/${p.id}`, { method: "DELETE" });
      setPicked((l) => l.filter((x) => x !== p.id));
      await onDeleted([p.id]);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function removeMany() {
    const ids = pickedRows.map((p) => p.id);
    if (!ids.length) return;
    if (!window.confirm(`Supprimer ${ids.length} publication${ids.length > 1 ? "s" : ""} ? Cette action est définitive.`)) return;
    setBusyId("bulk");
    setMsg("");
    try {
      const res = await api("/posts/bulk-delete", { method: "POST", body: JSON.stringify({ ids }) });
      setPicked([]);
      await onDeleted(res.deleted || []);
      if (res.skipped?.length) setMsg(`${res.skipped.length} publication(s) déjà publiée(s) non supprimée(s) — réservé aux administrateurs.`);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function duplicate(p) {
    setBusyId(p.id);
    setMsg("");
    try {
      const copy = await api(`/posts/${p.id}/duplicate`, { method: "POST" });
      await onDuplicated(copy);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Publications</h1>
          <p>Valider, planifier, publier — modifier, dupliquer ou supprimer</p>
        </div>
        <button className="btn" onClick={onRefresh}>Actualiser</button>
      </div>
      <div className="posts-tools">
        <input
          className="posts-search"
          placeholder="Rechercher une publication…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {pickedRows.length ? (
          <div className="posts-bulk">
            <strong>{pickedRows.length} sélectionnée{pickedRows.length > 1 ? "s" : ""}</strong>
            <button className="btn btn-danger" type="button" disabled={busyId === "bulk"} onClick={removeMany}>
              🗑 Supprimer
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setPicked([])}>Annuler</button>
          </div>
        ) : null}
      </div>
      {msg ? <div className="error" style={{ marginBottom: 10 }}>{msg}</div> : null}
      <div className="filters">
        {["all", ...PIPELINE.map((c) => c.id), "rejected"].map((f) => (
          <button key={f} type="button" className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>
            {f === "all" ? "Tous" : statusLabel(f)}
          </button>
        ))}
      </div>
      <div className="panel table-wrap">
        {!filtered.length ? (
          <div className="empty">
            <strong>Aucune publication</strong>
            Créez une affiche depuis Composer
          </div>
        ) : (
          <table className="posts">
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="Tout sélectionner"
                    checked={allOn}
                    onChange={() => setPicked(allOn ? [] : filtered.map((p) => p.id))}
                  />
                </th>
                <th></th>
                <th>Contenu</th>
                <th>Réseau</th>
                <th>Statut</th>
                <th>Mis à jour</th>
                <th style={{ width: 120 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className={picked.includes(p.id) ? "row-picked" : ""} style={{ cursor: "pointer" }} onClick={() => onOpen(p)}>
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label="Sélectionner"
                      checked={picked.includes(p.id)}
                      onChange={() => toggle(p.id)}
                    />
                  </td>
                  <td>{p.image_url ? <img className="thumb" src={p.image_url} alt="" /> : <div className="thumb" />}</td>
                  <td>
                    <strong>{p.title || p.product_name}</strong>
                    <div style={{ color: "var(--muted)", fontSize: 13 }}>{(p.caption || "").slice(0, 90)}</div>
                  </td>
                  <td><NetworkBadges post={p} /></td>
                  <td><span className={`badge ${p.status}`}>{statusLabel(p.status)}</span></td>
                  <td style={{ color: "var(--muted)" }}>{new Date(p.updated_at).toLocaleString("fr-FR")}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        title={p.status === "published" ? "Une publication publiée n’est plus modifiable" : "Modifier"}
                        disabled={p.status === "published" || busyId === p.id}
                        onClick={() => setEditing(p)}
                      >
                        ✎
                      </button>
                      <button type="button" className="icon-btn" title="Dupliquer" disabled={busyId === p.id} onClick={() => duplicate(p)}>
                        ⧉
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        title={deletable(p) ? "Supprimer" : "Réservé aux administrateurs (publication déjà publiée)"}
                        disabled={!deletable(p) || busyId === p.id}
                        onClick={() => removeOne(p)}
                      >
                        🗑
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {editing ? (
        <EditPostModal
          post={editing}
          onClose={() => setEditing(null)}
          onSaved={async (updated) => {
            setEditing(null);
            await onSaved(updated);
          }}
        />
      ) : null}
    </>
  );
}

function LibraryView({ posts, onOpen }) {
  const withImage = posts.filter((p) => p.image_url);
  return (
    <>
      <div className="topbar">
        <div>
          <h1>Bibliothèque</h1>
          <p>Visuels enregistrés</p>
        </div>
      </div>
      {!withImage.length ? (
        <div className="panel empty">
          <strong>Bibliothèque vide</strong>
          Les visuels des affiches apparaîtront ici
        </div>
      ) : (
        <div className="library-grid">
          {withImage.map((p) => (
            <button key={p.id} type="button" className="panel lib-card" style={{ textAlign: "left", padding: 0, border: "1px solid var(--line)" }} onClick={() => onOpen(p)}>
              <div className="media" style={{ backgroundImage: `url(${p.image_url})` }} />
              <div className="body">
                <strong>{p.title || p.product_name}</strong>
                <span>{postNetworks(p).join(", ")} · {statusLabel(p.status)}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function CalendarView({ posts, onOpen, onRefresh }) {
  const now = new Date();
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const today = now.getDate();
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();
  const first = new Date(year, month, 1);
  const startPad = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const [dragOverDay, setDragOverDay] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(null); // { post, day }
  const [calView, setCalView] = useState("month"); // day | week | month

  const queue = useMemo(
    () => posts.filter((p) => ["approved", "scheduled", "draft", "in_review"].includes(p.status) && p.status !== "published"),
    [posts]
  );
  const readyQueue = useMemo(
    () => posts.filter((p) => p.status === "approved" || (p.status === "scheduled" && p.scheduled_at)),
    [posts]
  );

  const byDay = useMemo(() => {
    const map = {};
    for (const p of posts) {
      const raw = p.scheduled_at || p.published_at;
      if (!raw) continue;
      const dt = new Date(raw);
      if (dt.getMonth() !== month || dt.getFullYear() !== year) continue;
      (map[dt.getDate()] ||= []).push(p);
    }
    return map;
  }, [posts, month, year]);

  function onDragStart(e, post) {
    e.dataTransfer.setData("text/post-id", String(post.id));
    e.dataTransfer.effectAllowed = "move";
  }

  function onDropDay(e, day) {
    e.preventDefault();
    setDragOverDay(null);
    const id = Number(e.dataTransfer.getData("text/post-id"));
    const post = posts.find((p) => p.id === id);
    if (!post || !day) return;
    if (!["approved", "scheduled"].includes(post.status)) {
      setError("Seules les affiches Approuvées ou déjà Planifiées peuvent être déposées.");
      return;
    }
    const dayDate = new Date(year, month, day, 10, 0, 0, 0);
    if (dayDate.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
      setError("Impossible de planifier sur une date passée.");
      return;
    }
    setError("");
    setPending({ post, day });
  }

  async function confirmSchedule({ mode, scheduled_at, networks, placements, tiktok }) {
    if (!pending?.post) return;
    const nets = networks?.length ? networks : postNetworks(pending.post);
    if (!nets.length) {
      setError("Choisissez au moins un réseau");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const post = pending.post;
      if (tiktok) {
        await api(`/accounts/social/tiktok/consent/${post.id}`, {
          method: "POST",
          body: JSON.stringify(tiktok),
        });
      }
      await api(`/posts/${post.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          networks: nets,
          network: nets.join(","),
          placements: normalizeClientPlacements(placements, nets, post.format || "feed"),
          ...(mode === "schedule" && post.status !== "approved" ? { scheduled_at } : {}),
        }),
      });
      const tiktokPart = tiktok ? { tiktok } : {};
      if (mode === "now") {
        if (post.status === "approved") {
          await api(`/posts/${post.id}/transition`, {
            method: "POST",
            body: JSON.stringify({ action: "publish", ...tiktokPart }),
          });
        } else if (post.status === "scheduled") {
          await api(`/posts/${post.id}/transition`, {
            method: "POST",
            body: JSON.stringify({ action: "publish", ...tiktokPart }),
          });
        }
      } else if (post.status === "approved") {
        await api(`/posts/${post.id}/transition`, {
          method: "POST",
          body: JSON.stringify({ action: "schedule", scheduled_at, ...tiktokPart }),
        });
      } else {
        await api(`/posts/${post.id}`, {
          method: "PATCH",
          body: JSON.stringify({ scheduled_at }),
        });
      }
      setPending(null);
      await onRefresh?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const pendingDayPosts = pending
    ? byDay[pending.day] || []
    : [];

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Calendrier</h1>
          <p>Dates de sortie. La file d’envoi se crée toute seule.</p>
        </div>
        <div className="btn-row">
          <div className="cal-view-tabs">
            {[["day", "Jour"], ["week", "Semaine"], ["month", "Mois"]].map(([id, label]) => (
              <button key={id} type="button" className={`chip ${calView === id ? "on" : ""}`} onClick={() => setCalView(id)}>
                {label}
              </button>
            ))}
          </div>
          <button className="btn" type="button" onClick={() => setCursor(new Date(year, month - 1, 1))}>←</button>
          <button className="btn" type="button" onClick={() => setCursor(new Date(now.getFullYear(), now.getMonth(), 1))}>
            Aujourd’hui
          </button>
          <button className="btn" type="button" onClick={() => setCursor(new Date(year, month + 1, 1))}>→</button>
        </div>
      </div>

      {error ? <div className="error">{error}</div> : null}

      <div className="calendar-layout">
        <aside className="panel cal-queue">
          <div className="section-head">
            <h2>À planifier</h2>
            <span className="count">{readyQueue.length}</span>
          </div>
          <p className="cal-queue-hint">Glissez vers un jour du mois</p>
          <div className="cal-queue-list">
            {!readyQueue.length ? (
              <div className="empty-inline">
                <strong>Rien à glisser</strong>
                <span>Approuvez une affiche dans le pipeline.</span>
              </div>
            ) : (
              readyQueue.map((p) => (
                <div
                  key={p.id}
                  className="cal-queue-item"
                  draggable
                  onDragStart={(e) => onDragStart(e, p)}
                >
                  <div className="cal-queue-thumb">
                    {p.image_url ? <img src={p.image_url} alt="" /> : <span>{(p.product_name || "?").slice(0, 1)}</span>}
                  </div>
                  <div>
                    <strong>{p.title || p.product_name}</strong>
                    <small>
                      {statusLabel(p.status)}
                      {p.scheduled_at ? ` · ${new Date(p.scheduled_at).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
                    </small>
                  </div>
                  <button type="button" className="linkish" onClick={() => onOpen(p)}>Voir</button>
                </div>
              ))
            )}
          </div>
          {queue.length > readyQueue.length ? (
            <small className="cal-queue-note">
              {queue.length - readyQueue.length} autre(s) en brouillon / validation
            </small>
          ) : null}
          <QueueView embedded onOpen={onOpen} />
        </aside>

        <div className="panel calendar">
          <div className="cal-month-label">
            {cursor.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
          </div>
          <div className="cal-grid">
            {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((w) => (
              <div className="cal-head" key={w}>{w}</div>
            ))}
            {cells.map((d, i) => (
              <div
                className={[
                  "cal-day",
                  d ? "" : "muted",
                  isCurrentMonth && d === today ? "today" : "",
                  dragOverDay === d ? "drop-target" : "",
                ].join(" ")}
                key={i}
                onDragOver={(e) => {
                  if (!d) return;
                  e.preventDefault();
                  setDragOverDay(d);
                }}
                onDragLeave={() => setDragOverDay((cur) => (cur === d ? null : cur))}
                onDrop={(e) => onDropDay(e, d)}
              >
                {d ? <strong>{d}</strong> : null}
                {(byDay[d] || []).slice(0, 3).map((p) => {
                  const net = postNetworks(p)[0];
                  return (
                  <button
                    key={p.id}
                    type="button"
                    className={`cal-event ${p.status}`}
                    style={{ borderLeftColor: NET_COLORS[net] || "#94a3b8" }}
                    draggable={p.status === "scheduled"}
                    onDragStart={(e) => onDragStart(e, p)}
                    onClick={() => onOpen(p)}
                  >
                    <i style={{ background: NET_COLORS[net] || "#94a3b8" }} />
                    {networkLabelFr(net)}: {p.title || p.product_name}
                  </button>
                  );
                })}
                {(byDay[d] || []).length > 3 ? (
                  <small className="cal-more">+{(byDay[d] || []).length - 3}</small>
                ) : null}
              </div>
            ))}
          </div>
          {calView !== "month" ? (
            <div className="cal-agenda panel">
              <h3>{calView === "day" ? "Agenda du jour" : "Agenda de la semaine"}</h3>
              {(calView === "day"
                ? (byDay[isCurrentMonth ? today : 1] || [])
                : Object.values(byDay).flat()
              ).map((p) => {
                const net = postNetworks(p)[0];
                return (
                  <button type="button" className="cal-agenda-row" key={p.id} onClick={() => onOpen(p)}>
                    <span className="cal-dot" style={{ background: NET_COLORS[net] || "#94a3b8" }} />
                    <strong>{p.title || p.product_name}</strong>
                    <small>
                      {networkLabelFr(net)} ·{" "}
                      {p.scheduled_at
                        ? new Date(p.scheduled_at).toLocaleString("fr-FR", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
                        : statusLabel(p.status)}
                    </small>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>

      {pending ? (
        <ScheduleModal
          key={`${pending.post.id}-${pending.day}`}
          busy={busy}
          postTitle={pending.post.title || pending.post.product_name}
          networks={postNetworks(pending.post)}
          placements={pending.post.placements}
          format={pending.post.format || "feed"}
          allowPublishNow={["approved", "scheduled"].includes(pending.post.status)}
          title="Choisir la date"
          dateOnly
          initialDate={new Date(year, month, pending.day, 10, 0, 0, 0)}
          existingPosts={pendingDayPosts.filter((p) => p.id !== pending.post.id)}
          onClose={() => setPending(null)}
          onConfirm={confirmSchedule}
        />
      ) : null}
    </>
  );
}

function statusBadge(configured, test) {
  if (!configured) return <span className="badge">Non configuré</span>;
  if (!test) return <span className="badge ready">Enregistré — non testé</span>;
  if (test.ok) return <span className="badge published">Testé et connecté</span>;
  if (test.status === "no_credits") return <span className="badge scheduled">Clés OK — sans crédits</span>;
  if (test.status === "skipped") return <span className="badge ready">Enregistré</span>;
  return <span className="badge rejected">Échec du test</span>;
}

function testLineClass(test) {
  if (!test) return "";
  if (test.ok) return "ok";
  if (test.status === "no_credits") return "warn";
  if (test.status === "skipped") return "";
  return "fail";
}

function SettingsView() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busySection, setBusySection] = useState("");
  const [tests, setTests] = useState({});
  const [form, setForm] = useState({
    openai_api_key: "",
    openai_text_model: "gpt-4o-mini",
    openai_image_model: "gpt-image-2.6-flare",
    anthropic_api_key: "",
    anthropic_model: "",
    hf_api_key_id: "",
    hf_api_key_secret: "",
    meta_app_id: "",
    meta_app_secret: "",
    meta_page_access_token: "",
    tiktok_client_key: "",
    tiktok_client_secret: "",
    tiktok_access_token: "",
    public_base_url: "",
    frontend_base_url: "",
    pinterest_app_id: "",
    pinterest_app_secret: "",
    tumblr_consumer_key: "",
    tumblr_consumer_secret: "",
    reddit_client_id: "",
    reddit_client_secret: "",
  });
  const [social, setSocial] = useState(null);
  const [socialMsg, setSocialMsg] = useState("");

  async function load() {
    const d = await api("/settings/integrations");
    setData(d);
    setForm((f) => ({
      ...f,
      openai_text_model: d.openai?.text_model || f.openai_text_model || "gpt-4o-mini",
      openai_image_model: d.openai?.image_model || f.openai_image_model || "gpt-image-2.6-flare",
      openai_api_key: "",
      anthropic_model: d.claude?.model || f.anthropic_model || "",
      anthropic_api_key: "",
      hf_api_key_id: "",
      hf_api_key_secret: "",
      meta_app_secret: "",
      meta_page_access_token: "",
      tiktok_client_secret: "",
      tiktok_access_token: "",
      public_base_url: d.oauth?.public_base_url || f.public_base_url || "",
      frontend_base_url: d.oauth?.frontend_base_url || f.frontend_base_url || "",
      pinterest_app_secret: "",
      tumblr_consumer_secret: "",
      reddit_client_secret: "",
    }));
    try {
      setSocial(await api("/accounts/social"));
    } catch {
      setSocial(null);
    }
  }

  useEffect(() => {
    load().catch((e) => setError(e.message));
    const q = new URLSearchParams(window.location.search);
    const net = q.get("social");
    if (net) {
      setSocialMsg(q.get("ok") === "1" ? `${net} connecté` : `Connexion ${net} échouée${q.get("reason") ? ` : ${q.get("reason")}` : ""}`);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  async function saveSocialApp(section, fields, clearFields) {
    setBusySection(section);
    setError("");
    try {
      const payload = {};
      fields.forEach((key) => {
        const value = form[key];
        if (typeof value === "string" && value.trim()) payload[key] = value.trim();
      });
      const d = await api("/settings/integrations", { method: "PUT", body: JSON.stringify(payload) });
      setData(d);
      setForm((f) => {
        const next = { ...f };
        clearFields.forEach((key) => {
          next[key] = "";
        });
        return next;
      });
      setSocial(await api("/accounts/social"));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusySection("");
    }
  }

  async function connectSocial(busyKey, network = busyKey) {
    setBusySection(busyKey);
    setError("");
    try {
      const d = await api(`/accounts/social/${network}/start`, { method: "POST", body: "{}" });
      window.location.href = d.url;
    } catch (err) {
      setError(err.message);
      setBusySection("");
    }
  }

  async function disconnectSocial(network) {
    if (!window.confirm(`Déconnecter ${network} ?`)) return;
    setBusySection(network);
    try {
      setSocial(await api(`/accounts/social/${network}`, { method: "DELETE" }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusySection("");
    }
  }

  async function refreshSocial(network) {
    setBusySection(network);
    try {
      setSocial(await api(`/accounts/social/${network}/refresh`, { method: "POST", body: "{}" }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusySection("");
    }
  }

  async function chooseTarget(network, targetId) {
    try {
      setSocial(await api(`/accounts/social/${network}/target`, {
        method: "POST",
        body: JSON.stringify({ target_id: targetId }),
      }));
    } catch (err) {
      setError(err.message);
    }
  }

  function setField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function saveAndTest(section, fields, clearFields = []) {
    setBusySection(section);
    setError("");
    try {
      const payload = {};
      fields.forEach((key) => {
        const value = form[key];
        if (typeof value === "string" && value.trim()) payload[key] = value.trim();
      });
      const d = await api("/settings/integrations", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setData(d);
      setForm((f) => {
        const next = { ...f };
        clearFields.forEach((key) => {
          next[key] = "";
        });
        return next;
      });

      const result = await api(`/settings/integrations/test/${section}`, {
        method: "POST",
        body: "{}",
      });
      setTests((t) => ({ ...t, [section]: result }));
      try {
        setSocial(await api("/accounts/social"));
      } catch {
        /* la liaison se relit au prochain chargement */
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusySection("");
    }
  }

  if (!data) {
    return (
      <>
        <div className="topbar">
          <div>
            <h1>Paramètres</h1>
            <p>IA, publication, puis liaison des comptes</p>
          </div>
        </div>
        {error ? <div className="error">{error}</div> : null}
        <div className="panel empty">Chargement</div>
      </>
    );
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Paramètres</h1>
          <p>IA, publication, puis liaison des comptes</p>
        </div>
      </div>
      {error ? <div className="error">{error}</div> : null}

      <div className="settings-grid">
        <div className="panel integ">
          <h3>
            <span className={`dot ${tests.openai?.ok || data.openai?.configured ? "on" : ""}`} />
            ChatGPT
          </h3>
          <p>OpenAI — fallback texte/images si Claude / Studio inactifs</p>
          {statusBadge(!!data.openai?.configured, tests.openai)}
          {data.openai?.api_key_masked ? (
            <p className="masked">Clé enregistrée {data.openai.api_key_masked}</p>
          ) : null}
          {tests.openai ? (
            <p className={`test-line ${testLineClass(tests.openai)}`}>{tests.openai.message}</p>
          ) : null}
          <div className="field" style={{ marginTop: 12 }}>
            <label>Clé API OpenAI</label>
            <input
              type="password"
              autoComplete="off"
              placeholder={data.openai?.configured ? "Laisser vide pour conserver" : "Coller sk-proj-…"}
              value={form.openai_api_key}
              onChange={(e) => setField("openai_api_key", e.target.value)}
            />
          </div>
          <div className="field">
            <label>Modèle texte</label>
            <input
              value={form.openai_text_model}
              onChange={(e) => setField("openai_text_model", e.target.value)}
              placeholder="gpt-4o-mini"
            />
          </div>
          <div className="field">
            <label>Modèle image</label>
            <input
              value={form.openai_image_model}
              onChange={(e) => setField("openai_image_model", e.target.value)}
              placeholder="gpt-image-2.6-flare"
            />
          </div>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busySection === "openai"}
              onClick={() =>
                saveAndTest(
                  "openai",
                  ["openai_api_key", "openai_text_model", "openai_image_model"],
                  ["openai_api_key"]
                )
              }
            >
              {busySection === "openai" ? "Test…" : "Enregistrer et tester"}
            </button>
          </div>
        </div>

        <div className="panel integ">
          <h3>
            <span className={`dot ${tests.claude?.ok || data.claude.configured ? "on" : ""}`} />
            Claude
          </h3>
          <p>Textes — prioritaire si actif</p>
          {statusBadge(data.claude.configured, tests.claude)}
          {data.claude.api_key_masked ? (
            <p className="masked">Clé enregistrée {data.claude.api_key_masked}</p>
          ) : null}
          {tests.claude ? (
            <p className={`test-line ${testLineClass(tests.claude)}`}>{tests.claude.message}</p>
          ) : null}
          <div className="field" style={{ marginTop: 12 }}>
            <label>Clé API</label>
            <input
              type="password"
              autoComplete="off"
              placeholder={data.claude.configured ? "Laisser vide pour conserver" : "Coller sk-ant-…"}
              value={form.anthropic_api_key}
              onChange={(e) => setField("anthropic_api_key", e.target.value)}
            />
          </div>
          <div className="field">
            <label>Modèle</label>
            <input
              value={form.anthropic_model}
              onChange={(e) => setField("anthropic_model", e.target.value)}
              placeholder="claude-sonnet-5-5"
            />
          </div>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busySection === "claude"}
              onClick={() =>
                saveAndTest("claude", ["anthropic_api_key", "anthropic_model"], ["anthropic_api_key"])
              }
            >
              {busySection === "claude" ? "Test…" : "Enregistrer et tester"}
            </button>
          </div>
        </div>

        <div className="panel integ">
          <h3>
            <span className={`dot ${tests.higgsfield?.ok || data.higgsfield.configured ? "on" : ""}`} />
            Studio visuel
          </h3>
          <p>Images Higgsfield — prioritaire (tes 5 $ API)</p>
          {statusBadge(data.higgsfield.configured, tests.higgsfield)}
          {data.higgsfield.key_id_masked || data.higgsfield.key_secret_masked ? (
            <p className="masked">
              ID {data.higgsfield.key_id_masked || "—"} · Secret {data.higgsfield.key_secret_masked || "—"}
            </p>
          ) : null}
          {tests.higgsfield ? (
            <p className={`test-line ${testLineClass(tests.higgsfield)}`}>{tests.higgsfield.message}</p>
          ) : null}
          <div className="field" style={{ marginTop: 12 }}>
            <label>Key ID</label>
            <input
              type="password"
              autoComplete="off"
              placeholder={data.higgsfield.key_id_set ? "Laisser vide pour conserver" : "Key ID"}
              value={form.hf_api_key_id}
              onChange={(e) => setField("hf_api_key_id", e.target.value)}
            />
          </div>
          <div className="field">
            <label>Key Secret</label>
            <input
              type="password"
              autoComplete="off"
              placeholder={data.higgsfield.configured ? "Laisser vide pour conserver" : "Key Secret"}
              value={form.hf_api_key_secret}
              onChange={(e) => setField("hf_api_key_secret", e.target.value)}
            />
          </div>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busySection === "higgsfield"}
              onClick={() =>
                saveAndTest(
                  "higgsfield",
                  ["hf_api_key_id", "hf_api_key_secret"],
                  ["hf_api_key_id", "hf_api_key_secret"]
                )
              }
            >
              {busySection === "higgsfield" ? "Test…" : "Enregistrer et tester"}
            </button>
          </div>
        </div>

        <div className="panel integ">
          <h3>
            <span className={`dot ${data.meta.configured ? "on" : ""}`} />
            Facebook et Instagram
          </h3>
          <p>Publication Meta</p>
          {statusBadge(data.meta.configured, tests.meta)}
          {data.meta.token_masked ? <p className="masked">Token {data.meta.token_masked}</p> : null}
          {tests.meta ? (
            <p className={`test-line ${testLineClass(tests.meta)}`}>{tests.meta.message}</p>
          ) : null}
          <div className="field" style={{ marginTop: 12 }}>
            <label>App ID</label>
            <input
              value={form.meta_app_id}
              onChange={(e) => setField("meta_app_id", e.target.value)}
              placeholder="App ID"
            />
          </div>
          <div className="field">
            <label>App Secret</label>
            <input
              type="password"
              autoComplete="off"
              value={form.meta_app_secret}
              onChange={(e) => setField("meta_app_secret", e.target.value)}
              placeholder={data.meta.configured ? "Laisser vide pour conserver" : "App Secret"}
            />
          </div>
          <div className="field">
            <label>Page Access Token</label>
            <input
              type="password"
              autoComplete="off"
              value={form.meta_page_access_token}
              onChange={(e) => setField("meta_page_access_token", e.target.value)}
              placeholder={data.meta.configured ? "Laisser vide pour conserver" : "Token page"}
            />
          </div>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busySection === "meta"}
              onClick={() =>
                saveAndTest(
                  "meta",
                  ["meta_app_id", "meta_app_secret", "meta_page_access_token"],
                  ["meta_app_secret", "meta_page_access_token"]
                )
              }
            >
              {busySection === "meta" ? "Test…" : "Enregistrer et tester"}
            </button>
          </div>
        </div>

        <div className="panel integ">
          <h3>
            <span className={`dot ${data.tiktok.configured ? "on" : ""}`} />
            TikTok
          </h3>
          <p>Publication TikTok</p>
          {statusBadge(data.tiktok.configured, tests.tiktok)}
          {data.tiktok.client_key_masked ? (
            <p className="masked">Client key {data.tiktok.client_key_masked}</p>
          ) : null}
          {tests.tiktok ? (
            <p className={`test-line ${testLineClass(tests.tiktok)}`}>{tests.tiktok.message}</p>
          ) : null}
          <div className="field" style={{ marginTop: 12 }}>
            <label>Client Key</label>
            <input
              value={form.tiktok_client_key}
              onChange={(e) => setField("tiktok_client_key", e.target.value)}
              placeholder="Client Key"
            />
          </div>
          <div className="field">
            <label>Client Secret</label>
            <input
              type="password"
              autoComplete="off"
              value={form.tiktok_client_secret}
              onChange={(e) => setField("tiktok_client_secret", e.target.value)}
              placeholder={data.tiktok.client_key_masked ? "Laisser vide pour conserver" : "Client Secret"}
            />
          </div>
          <div className="field">
            <label>Jeton du compte</label>
            <input
              type="password"
              autoComplete="off"
              value={form.tiktok_access_token}
              onChange={(e) => setField("tiktok_access_token", e.target.value)}
              placeholder={data.tiktok.token_masked ? "Laisser vide pour conserver" : "Jeton de publication"}
            />
          </div>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busySection === "tiktok"}
              onClick={() =>
                saveAndTest(
                  "tiktok",
                  ["tiktok_client_key", "tiktok_client_secret", "tiktok_access_token"],
                  ["tiktok_client_secret", "tiktok_access_token"]
                )
              }
            >
              {busySection === "tiktok" ? "Test…" : "Enregistrer et tester"}
            </button>
          </div>
          <p className="field-hint">La connexion du compte se fait plus bas, avec Connecter le compte. Le jeton manuel reste un secours.</p>
        </div>
      </div>

      <section className="link-board">
        <div className="link-board-head">
          <div>
            <p className="link-kicker">Comptes externes</p>
            <h2>Liaison des réseaux</h2>
            <p>Trois étapes, toujours dans le même ordre : adresse du studio, application du réseau, puis autorisation du compte.</p>
          </div>
          {socialMsg ? <div className={`link-toast ${socialMsg.includes("échou") ? "fail" : "ok"}`}>{socialMsg}</div> : null}
        </div>

        <ol className="link-steps">
          <li className={form.public_base_url ? "done" : ""}>
            <span>1</span>
            <div>
              <strong>Adresse du studio</strong>
              <small>Où le réseau renvoie après autorisation</small>
            </div>
          </li>
          <li>
            <span>2</span>
            <div>
              <strong>Application</strong>
              <small>ID + secret créés chez le réseau</small>
            </div>
          </li>
          <li>
            <span>3</span>
            <div>
              <strong>Compte client</strong>
              <small>Le client autorise, sans mot de passe</small>
            </div>
          </li>
        </ol>

        <div className="link-urls panel">
          <div className="section-head" style={{ padding: "0 0 12px" }}>
            <h2>Étape 1 · Adresses</h2>
          </div>
          <div className="link-url-grid">
            <div className="field">
              <label>URL publique de l’API</label>
              <input
                value={form.public_base_url}
                onChange={(e) => setField("public_base_url", e.target.value)}
                placeholder="http://127.0.0.1:8001"
              />
            </div>
            <div className="field">
              <label>URL de retour vers l’interface</label>
              <input
                value={form.frontend_base_url}
                onChange={(e) => setField("frontend_base_url", e.target.value)}
                placeholder="http://127.0.0.1:5174"
              />
            </div>
          </div>
          <button
            className="btn btn-primary"
            type="button"
            disabled={busySection === "oauth"}
            onClick={() => saveSocialApp("oauth", ["public_base_url", "frontend_base_url"], [])}
          >
            {busySection === "oauth" ? "Enregistrement…" : "Enregistrer les adresses"}
          </button>
        </div>

        <div className="link-grid">
          {[
            {
              id: "pinterest",
              title: "Pinterest",
              role: "Catalogue visuel · tableaux",
              portal: "developers.pinterest.com",
              targetLabel: "Tableau par défaut",
              idKey: "pinterest_app_id",
              secretKey: "pinterest_app_secret",
              idLabel: "App ID",
              configured: data.pinterest?.configured,
              note: "",
            },
            {
              id: "tumblr",
              title: "Tumblr",
              role: "Vitrine · blogs",
              portal: "tumblr.com/oauth/apps",
              targetLabel: "Blog par défaut",
              idKey: "tumblr_consumer_key",
              secretKey: "tumblr_consumer_secret",
              idLabel: "Consumer Key",
              configured: data.tumblr?.configured,
              note: "",
            },
            {
              id: "reddit",
              title: "Reddit",
              role: "Communautés · publications",
              portal: "reddit.com/prefs/apps",
              targetLabel: "Communauté par défaut",
              idKey: "reddit_client_id",
              secretKey: "reddit_client_secret",
              idLabel: "Client ID",
              configured: data.reddit?.configured,
              note: "Publication automatique soumise à l’accord commercial de Reddit.",
            },
            {
              id: "tiktok",
              title: "TikTok",
              role: "Vidéos · compte officiel",
              portal: "developers.tiktok.com",
              targetLabel: "Compte TikTok",
              idKey: "tiktok_client_key",
              secretKey: "tiktok_client_secret",
              idLabel: "Client Key",
              configured: Boolean(social?.tiktok?.app_ready || data.tiktok?.configured),
              note: "En sandbox, connectez un compte cible. La vidéo part dans la boîte de réception TikTok, puis se termine dans l’application.",
            },
          ].map((net) => {
            const st = social?.[net.id] || {};
            const step = st.connected ? 3 : net.configured ? 2 : 1;
            return (
              <article className={`link-card ${st.connected ? "is-on" : ""}`} key={net.id} style={{ "--net": NET_COLORS[net.id] }}>
                <header className="link-card-head">
                  <div>
                    <h3>{net.title}</h3>
                    <p>{net.role}</p>
                  </div>
                  <span className={`link-status ${st.connected ? "on" : net.configured ? "ready" : ""}`}>
                    {st.connected ? st.account_name || "Connecté" : net.configured ? "App prête" : "À configurer"}
                  </span>
                </header>

                <div className="link-card-steps">
                  <span className={step >= 1 ? "on" : ""}>App</span>
                  <span className={step >= 2 ? "on" : ""}>Autoriser</span>
                  <span className={step >= 3 ? "on" : ""}>Cible</span>
                </div>

                {net.note ? <p className="link-note">{net.note}</p> : null}

                <div className="link-block">
                  <small>Étape 2 · Application · {net.portal}</small>
                  <div className="field">
                    <label>{net.idLabel}</label>
                    <input value={form[net.idKey]} onChange={(e) => setField(net.idKey, e.target.value)} placeholder={net.idLabel} />
                  </div>
                  <div className="field">
                    <label>Secret</label>
                    <input
                      type="password"
                      autoComplete="off"
                      value={form[net.secretKey]}
                      onChange={(e) => setField(net.secretKey, e.target.value)}
                      placeholder={net.configured ? "Laisser vide pour conserver" : "Secret"}
                    />
                  </div>
                  {st.redirect_uri ? (
                    <div className="link-callback">
                      <span>URL de retour à coller chez {net.title}</span>
                      <code>{st.redirect_uri}</code>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => navigator.clipboard?.writeText(st.redirect_uri)}
                      >
                        Copier
                      </button>
                    </div>
                  ) : null}
                  <button
                    className="btn"
                    type="button"
                    disabled={busySection === `link-${net.id}`}
                    onClick={() => saveSocialApp(net.id, [net.idKey, net.secretKey, "public_base_url", "frontend_base_url"], [net.secretKey])}
                  >
                    {busySection === `link-${net.id}` ? "…" : "Enregistrer l’application"}
                  </button>
                </div>

                <div className="link-block">
                  <small>Étape 3 · Compte</small>
                  <div className="btn-row">
                    <button
                      className="btn btn-primary"
                      type="button"
                      disabled={busySection === `link-${net.id}` || !net.configured}
                      onClick={() => connectSocial(`link-${net.id}`, net.id)}
                    >
                      {st.connected ? "Reconnecter" : "Connecter le compte"}
                    </button>
                    {st.connected ? (
                      <>
                        <button className="btn" type="button" disabled={busySection === `link-${net.id}`} onClick={() => refreshSocial(net.id)}>
                          Actualiser
                        </button>
                        <button className="btn" type="button" disabled={busySection === `link-${net.id}`} onClick={() => disconnectSocial(net.id)}>
                          Déconnecter
                        </button>
                      </>
                    ) : null}
                  </div>
                  {st.connected && (st.targets || []).length ? (
                    <div className="field">
                      <label>{net.targetLabel}</label>
                      <select value={st.default_target || ""} onChange={(e) => chooseTarget(net.id, e.target.value)}>
                        {(st.targets || []).map((t) => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}

        </div>
      </section>

      <BrandKitPanel />
    </>
  );
}

const CHAT_KEY = "bss_chat_v1";
const CHAT_STYLES = [
  { id: "auto", label: "Libre" },
  { id: "prixchoc", label: "Prix choc" },
  { id: "flash", label: "Offre flash" },
  { id: "barre", label: "Prix barré" },
];
const CHAT_FORMATS = [
  { id: "feed", label: "Carré 1:1" },
  { id: "story", label: "Story 9:16" },
  { id: "landscape", label: "Paysage 16:9" },
];
const CHAT_SUGGESTIONS = [
  {
    tag: "Prix choc",
    title: "Radiateur à prix choc",
    text: "Affiche prix choc pour un radiateur aluminium à 24 DT l’élément",
    style: "prixchoc",
  },
  {
    tag: "Offre flash",
    title: "Pack chauffage central",
    text: "Offre flash pack chauffage central à 2500 DT : 1 chaudière, 3 radiateurs, 1 sèche-serviettes",
    style: "flash",
  },
  {
    tag: "Story",
    title: "Promo du week-end",
    text: "Story verticale promo −20 % sur la robinetterie ce week-end",
    style: "auto",
    format: "story",
  },
];

function loadChat() {
  try {
    const raw = localStorage.getItem(CHAT_KEY);
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

const ratioOf = (fmt) => (fmt === "story" ? "9 / 16" : fmt === "landscape" ? "16 / 9" : "1 / 1");

const HIST_KEY = "bss_chat_hist_v1";
const newConvId = () => `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

function chatTitle(msgs) {
  const u = (msgs || []).find((m) => m.role === "user" && m.text);
  return u ? u.text.replace(/\s+/g, " ").trim().slice(0, 64) : "Nouvelle conversation";
}

function loadHist() {
  try {
    const raw = localStorage.getItem(HIST_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (Array.isArray(data)) return data;
    const old = loadChat(); // migration de l’ancien chat unique
    if (old.length) {
      return [{ id: newConvId(), title: chatTitle(old), updated: Date.now(), messages: old, caps: {}, saved: {} }];
    }
  } catch {
    /* ignore */
  }
  return [];
}

function histGroup(ts) {
  const d = new Date(ts);
  const startToday = new Date();
  startToday.setHours(0, 0, 0, 0);
  const diff = Math.floor((startToday - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  if (diff <= 0) return "Aujourd’hui";
  if (diff === 1) return "Hier";
  if (diff < 7) return "7 derniers jours";
  if (diff < 30) return "30 derniers jours";
  return "Plus ancien";
}

function convThumb(c) {
  for (const m of c.messages || []) {
    if (m.role === "assistant" && m.images?.[0]?.url) return m.images[0].url;
  }
  return "";
}

function convImageCount(c) {
  return (c.messages || []).reduce((n, m) => n + (m.images?.length || 0), 0);
}

function fileToDataUrl(file, max = 1400) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Image illisible"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Image illisible"));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const t = document.createElement("canvas");
        const ts = Math.min(1, 140 / Math.max(img.width, img.height));
        t.width = Math.max(1, Math.round(img.width * ts));
        t.height = Math.max(1, Math.round(img.height * ts));
        const tctx = t.getContext("2d");
        tctx.fillStyle = "#fff";
        tctx.fillRect(0, 0, t.width, t.height);
        tctx.drawImage(img, 0, 0, t.width, t.height);
        resolve({ dataUrl: c.toDataURL("image/jpeg", 0.88), preview: t.toDataURL("image/jpeg", 0.7) });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function ChatView({ onSaved, seed, onSeedUsed }) {
  const initRef = useRef(null);
  if (!initRef.current) {
    const h = loadHist().sort((a, b) => (b.updated || 0) - (a.updated || 0));
    initRef.current = { hist: h, cur: h[0] || null };
  }
  const [convs, setConvs] = useState(initRef.current.hist);
  const [curId, setCurId] = useState(initRef.current.cur?.id || newConvId());
  const [histOpen, setHistOpen] = useState(() => typeof window === "undefined" || window.innerWidth >= 1500);
  const [histQuery, setHistQuery] = useState("");
  const [messages, setMessages] = useState(initRef.current.cur?.messages || []);
  const [text, setText] = useState("");
  const [style, setStyle] = useState("auto");
  const [format, setFormat] = useState("feed");
  const [footer, setFooter] = useState(true);
  const [count, setCount] = useState(2);
  const [productName, setProductName] = useState("");
  const [product, setProduct] = useState(null);
  const [offer, setOffer] = useState("");
  const [showProduct, setShowProduct] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [savedUrls, setSavedUrls] = useState(initRef.current.cur?.saved || {});
  const [caps, setCaps] = useState(initRef.current.cur?.caps || {});
  const [showSettings, setShowSettings] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [templates, setTemplates] = useState(null);
  const [tplSaved, setTplSaved] = useState({});
  const [checkBusy, setCheckBusy] = useState({});
  const [styleImgs, setStyleImgs] = useState([]); // { id, preview, url, busy }
  const [picked, setPicked] = useState(null); // { msgId, url } — affiche choisie pour la légende
  const [chatNets, setChatNets] = useState(["instagram", "facebook"]); // réseaux à l’enregistrement

  function patchImage(url, patch) {
    setMessages((ms) =>
      ms.map((m) =>
        m.images?.some((i) => i.url === url)
          ? { ...m, images: m.images.map((i) => (i.url === url ? { ...i, ...patch } : i)) }
          : m
      )
    );
  }

  async function runImageCheck(url, ctx = {}) {
    setCheckBusy((b) => ({ ...b, [url]: true }));
    try {
      const res = await api("/generate/check", {
        method: "POST",
        body: JSON.stringify({
          image_url: url,
          request: ctx.request || "",
          product_name: ctx.product_name || "",
          offer_text: ctx.offer_text || "",
        }),
      });
      patchImage(url, { check: res });
    } catch (err) {
      patchImage(url, { check: { failed: true, message: err.message } });
    } finally {
      setCheckBusy((b) => {
        const n = { ...b };
        delete n[url];
        return n;
      });
    }
  }

  async function openTemplates() {
    setShowTemplates((v) => !v);
    if (templates === null) {
      try {
        setTemplates((await api("/templates")) || []);
      } catch (err) {
        setTemplates([]);
        setError(err.message);
      }
    }
  }

  function useTemplate(t) {
    setStyleImgs((l) =>
      l.length >= 3 || l.some((s) => s.url === t.image_url)
        ? l
        : [...l, { id: `t-${t.id}`, preview: t.image_url, url: t.image_url, busy: false, tpl: true, name: t.name }]
    );
    setShowTemplates(false);
    taRef.current?.focus();
  }

  async function saveImageAsTemplate(img) {
    setError("");
    try {
      const { title } = chatBrief();
      const name = window.prompt("Nom du modèle de style :", title.slice(0, 60));
      if (name === null) return;
      const row = await api("/templates", {
        method: "POST",
        body: JSON.stringify({ name: name.trim() || title, from_url: img.url }),
      });
      setTplSaved((s) => ({ ...s, [img.url]: row.id }));
      setTemplates((l) => (l ? [row, ...l] : l));
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveStyleImgAsTemplate(s) {
    if (!s.dataUrl) return;
    setError("");
    try {
      const name = window.prompt("Nom du modèle de style :", "Mon modèle");
      if (name === null) return;
      const row = await api("/templates", {
        method: "POST",
        body: JSON.stringify({ name: name.trim() || "Mon modèle", data_url: s.dataUrl }),
      });
      setStyleImgs((l) => l.map((x) => (x.id === s.id ? { ...x, url: row.image_url, preview: row.image_url, tpl: true, dataUrl: "" } : x)));
      setTemplates((l) => (l ? [row, ...l] : l));
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (!seed?.templates?.length) return;
    seed.templates.forEach((t) => useTemplate(t));
    onSeedUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  const fileRef = useRef(null);
  const endRef = useRef(null);
  const taRef = useRef(null);

  async function addStyleFiles(fileList) {
    const files = [...(fileList || [])].filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    setError("");
    const room = Math.max(0, 3 - styleImgs.length);
    for (const file of files.slice(0, room)) {
      const id = `s-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      try {
        const { dataUrl, preview } = await fileToDataUrl(file);
        setStyleImgs((l) => [...l, { id, preview, url: "", busy: true, dataUrl }]);
        const res = await api("/generate/style-ref", {
          method: "POST",
          body: JSON.stringify({ data_url: dataUrl }),
        });
        setStyleImgs((l) => l.map((s) => (s.id === id ? { ...s, url: res.url, busy: false } : s)));
      } catch (err) {
        setStyleImgs((l) => l.filter((s) => s.id !== id));
        setError(err.message || "Image de style impossible à envoyer");
      }
    }
  }

  function onPaste(e) {
    const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
    if (files.length) {
      e.preventDefault();
      addStyleFiles(files);
    }
  }

  // Synchronise la conversation courante dans l’historique
  useEffect(() => {
    if (!messages.length) return;
    setConvs((list) => {
      const prev = list.find((c) => c.id === curId);
      const changed = !prev || prev.messages.length !== messages.length;
      const next = {
        id: curId,
        title: prev?.title || chatTitle(messages),
        updated: changed ? Date.now() : prev.updated,
        messages: messages.slice(-60),
        caps,
        saved: savedUrls,
      };
      return prev ? list.map((c) => (c.id === curId ? next : c)) : [next, ...list];
    });
  }, [messages, caps, savedUrls, curId]);

  useEffect(() => {
    try {
      localStorage.setItem(HIST_KEY, JSON.stringify(convs.slice(0, 60)));
    } catch {
      /* ignore */
    }
  }, [convs]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  async function send(raw = text) {
    const msg = String(raw || "").trim();
    if (!msg || busy || styleImgs.some((s) => s.busy)) return;
    setError("");
    setBusy(true);
    const label = product?.display_name || product?.name || productName || "";
    const userMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      text: msg,
      editImage: editTarget?.url || "",
      productName: label,
      productImage: product?.image_url || "",
      styleThumbs: styleImgs.filter((s) => s.url).map((s) => s.preview),
    };
    setMessages((m) => [...m, userMsg]);
    setText("");
    const history = messages.filter((x) => x.role === "user").map((x) => x.text);
    const base = editTarget?.url || "";
    setEditTarget(null);
    setPending({ count, format });
    try {
      const data = await api("/generate/chat", {
        method: "POST",
        body: JSON.stringify({
          message: msg,
          style,
          format,
          batch_size: count,
          product_name: label,
          offer_text: offer,
          product_image: base ? "" : product?.image_url || "",
          base_image: base,
          style_refs: styleImgs.filter((s) => s.url).map((s) => s.url),
          footer,
          history,
        }),
      });
      const ctx = { request: msg, product_name: label, offer_text: offer };
      const aid = `a-${Date.now()}`;
      const imgs = data.images || [];
      setMessages((m) => [
        ...m,
        { id: aid, role: "assistant", text: data.reply || "", images: imgs, format, ctx },
      ]);
      if (imgs[0]?.url) setPicked({ msgId: aid, url: imgs[0].url });
      // Contrôle automatique du prix et des textes sur chaque image
      imgs.forEach((img) => runImageCheck(img.url, ctx));
    } catch (err) {
      setMessages((m) => [
        ...m,
        { id: `e-${Date.now()}`, role: "assistant", text: err.message, error: true },
      ]);
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  function chatBrief() {
    const lastUser = [...messages].reverse().find((m) => m.role === "user" && m.text);
    const fromText = (lastUser?.text || "").replace(/\s+/g, " ").trim();
    const title =
      product?.display_name || product?.name || productName || fromText.slice(0, 70) || "Affiche chat";
    return { title, offerText: offer || (title === fromText.slice(0, 70) ? "" : fromText) };
  }

  function patchCap(url, patch) {
    setCaps((c) => ({ ...c, [url]: { caption: "", hashtags: "", open: false, busy: false, ...(c[url] || {}), ...patch } }));
  }

  async function writeCaption(img, fmt) {
    patchCap(img.url, { open: true, busy: true });
    setError("");
    try {
      const { title, offerText } = chatBrief();
      const data = await api("/generate/copy", {
        method: "POST",
        body: JSON.stringify({
          product_name: title,
          offer_text: offerText,
          tone: "promo",
          network: "instagram",
          networks: ["instagram"],
          format: fmt || format,
        }),
      });
      const v = (data.variants || [])[0];
      if (!v) throw new Error("L’IA n’a pas renvoyé de légende");
      patchCap(img.url, { caption: v.caption || "", hashtags: v.hashtags || "", busy: false, dirty: Boolean(savedUrls[img.url]) });
    } catch (err) {
      patchCap(img.url, { busy: false });
      setError(err.message);
    }
  }

  async function updateSavedCaption(img) {
    const cap = caps[img.url];
    const id = savedUrls[img.url];
    if (!cap || !id) return;
    patchCap(img.url, { busy: true });
    try {
      const post = await api(`/posts/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ caption: (cap.caption || "").trim(), hashtags: (cap.hashtags || "").trim() }),
      });
      patchCap(img.url, { busy: false, dirty: false });
      onSaved?.(post);
    } catch (err) {
      patchCap(img.url, { busy: false });
      setError(err.message);
    }
  }

  async function saveImage(img, fmt) {
    setError("");
    const networks = chatNets.length ? chatNets : ["instagram"];
    const creative = fmt || format;
    const placements = normalizeClientPlacements({}, networks, creative);
    try {
      const { title, offerText } = chatBrief();
      const cap = caps[img.url] || {};
      const post = await api("/posts", {
        method: "POST",
        body: JSON.stringify({
          product_name: title,
          title,
          offer_text: offerText || "",
          tone: "promo",
          format: creative,
          networks,
          network: networks.join(","),
          placements,
          status: "draft",
          caption: (cap.caption || "").trim(),
          hashtags: (cap.hashtags || "").trim(),
          image_prompt: "",
          quality_check: img.check && !img.check.failed ? { ...img.check, image_url: img.url } : null,
          image_url: img.url,
          image_urls: [img.url],
        }),
      });
      setSavedUrls((s) => ({ ...s, [img.url]: post.id }));
      onSaved?.(post);
    } catch (err) {
      setError(err.message);
    }
  }

  function pickSuggestion(s) {
    setText(s.text);
    setStyle(s.style || "auto");
    if (s.format) setFormat(s.format);
    taRef.current?.focus();
  }

  function newChat() {
    if (busy) return;
    setCurId(newConvId());
    setMessages([]);
    setCaps({});
    setSavedUrls({});
    setEditTarget(null);
    setStyleImgs([]);
    setPicked(null);
    setError("");
    taRef.current?.focus();
  }

  function openConv(id) {
    if (busy || id === curId) return;
    const c = convs.find((x) => x.id === id);
    if (!c) return;
    setCurId(c.id);
    setMessages(c.messages || []);
    setCaps(c.caps || {});
    setSavedUrls(c.saved || {});
    setEditTarget(null);
    setPicked(null);
    setError("");
    if (typeof window !== "undefined" && window.innerWidth < 1100) setHistOpen(false);
  }

  function deleteConv(id) {
    if (busy) return;
    if (!window.confirm("Supprimer cette conversation de l’historique ? Les affiches déjà enregistrées restent dans Publications.")) return;
    setConvs((list) => list.filter((c) => c.id !== id));
    if (id === curId) newChat();
  }

  const histSorted = [...convs].sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const histFiltered = histQuery.trim()
    ? histSorted.filter((c) => (c.title || "").toLowerCase().includes(histQuery.trim().toLowerCase()))
    : histSorted;
  const histGroups = [];
  histFiltered.forEach((c) => {
    const label = histGroup(c.updated || Date.now());
    const last = histGroups[histGroups.length - 1];
    if (last && last.label === label) last.items.push(c);
    else histGroups.push({ label, items: [c] });
  });

  function onKey(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  const productLabel = product?.display_name || product?.name || productName;
  const empty = !messages.length && !busy;

  return (
    <div className={`chat-shell ${histOpen ? "with-hist" : ""}`}>
      {histOpen ? (
        <aside className="chat-hist" aria-label="Historique des conversations">
          <div className="chat-hist-head">
            <div>
              <strong>Historique</strong>
              <span>{convs.length} conversation{convs.length > 1 ? "s" : ""}</span>
            </div>
            <button type="button" className="chat-hist-x" onClick={() => setHistOpen(false)} aria-label="Masquer l’historique">
              ×
            </button>
          </div>
          <button type="button" className="chat-hist-new" onClick={newChat} disabled={busy || !messages.length}>
            + Nouvelle conversation
          </button>
          <input
            className="chat-hist-search"
            placeholder="Rechercher une conversation…"
            value={histQuery}
            onChange={(e) => setHistQuery(e.target.value)}
          />
          <div className="chat-hist-list">
            {!histFiltered.length ? (
              <p className="chat-hist-empty">
                {convs.length ? "Aucun résultat" : "Vos conversations apparaîtront ici dès le premier message."}
              </p>
            ) : (
              histGroups.map((g) => (
                <div key={g.label} className="chat-hist-group">
                  <h4>{g.label}</h4>
                  {g.items.map((c) => {
                    const thumb = convThumb(c);
                    const n = convImageCount(c);
                    return (
                      <div key={c.id} className={`chat-hist-item ${c.id === curId ? "active" : ""}`}>
                        <button type="button" className="chat-hist-open" onClick={() => openConv(c.id)} disabled={busy && c.id !== curId}>
                          <span className="chat-hist-thumb">
                            {thumb ? <img src={thumb} alt="" loading="lazy" /> : <b>B</b>}
                          </span>
                          <span className="chat-hist-txt">
                            <strong>{c.title || "Conversation"}</strong>
                            <small>
                              {n ? `${n} affiche${n > 1 ? "s" : ""} · ` : ""}
                              {new Date(c.updated || Date.now()).toLocaleString("fr-FR", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </small>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="chat-hist-del"
                          onClick={() => deleteConv(c.id)}
                          aria-label="Supprimer la conversation"
                          title="Supprimer"
                        >
                          🗑
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
          <p className="chat-hist-foot">Conservé sur cet ordinateur · les affiches enregistrées sont dans Publications</p>
        </aside>
      ) : null}
    <div className="chat-page">
      <header className="chat-head">
        <div className="chat-head-title">
          <span className="chat-head-mark">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
              <path d="M18 16l.8 2.2L21 19l-2.2.8L18 22l-.8-2.2L15 19l2.2-.8z" />
            </svg>
          </span>
          <div>
            <h1>Studio IA</h1>
            <p>1. Créer l’affiche · 2. Légende · 3. Enregistrer</p>
          </div>
        </div>
        <div className="chat-head-actions">
          <button className="btn btn-ghost" type="button" onClick={() => setHistOpen((v) => !v)}>
            🕘 Historique{convs.length ? ` (${convs.length})` : ""}
          </button>
          <button className="btn btn-ghost" type="button" onClick={newChat} disabled={busy || !messages.length}>
            + Nouvelle
          </button>
        </div>
      </header>

      <div className="chat-scroll">
        <div className="chat-col">
          {empty ? (
            <div className="chat-hero">
              <div className="chat-hero-mark">B</div>
              <h2>Que voulez-vous créer aujourd’hui ?</h2>
              <p>Écrivez en français simple, comme à un graphiste. Choisissez une idée ou lancez-vous.</p>
              <div className="chat-cards">
                {CHAT_SUGGESTIONS.map((s) => (
                  <button key={s.title} type="button" className="chat-card" onClick={() => pickSuggestion(s)}>
                    <span className="chat-card-tag">{s.tag}</span>
                    <strong>{s.title}</strong>
                    <span className="chat-card-text">{s.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="chat-msg user">
                <div className="chat-user-bubble">
                  {m.editImage || m.productImage ? (
                    <div className="chat-user-attach">
                      <img src={m.editImage || m.productImage} alt="" />
                      <span>{m.editImage ? "Affiche à modifier" : m.productName}</span>
                    </div>
                  ) : null}
                  {m.styleThumbs?.length ? (
                    <div className="chat-user-styles">
                      {m.styleThumbs.map((t, i) => (
                        <img key={i} src={t} alt="Modèle de style" />
                      ))}
                      <span>Modèle de style</span>
                    </div>
                  ) : null}
                  <div>{m.text}</div>
                </div>
              </div>
            ) : (
              <div key={m.id} className="chat-msg bot">
                <div className="chat-avatar">B</div>
                <div className="chat-bot-body">
                  <div className="chat-bot-name">Studio IA</div>
                  {m.text ? <p className={`chat-bot-text ${m.error ? "error" : ""}`}>{m.text}</p> : null}
                  {m.images?.length ? (
                    <div className="chat-compose">
                      <div className="chat-steps" aria-label="Étapes">
                        <span className="chat-step done">1 · Affiches</span>
                        <span className="chat-step-sep" />
                        <span className={`chat-step ${picked?.msgId === m.id ? "on" : ""}`}>2 · Légende</span>
                        <span className="chat-step-sep" />
                        <span className={`chat-step ${m.images.some((im) => savedUrls[im.url]) ? "done" : ""}`}>3 · Enregistrer</span>
                      </div>
                      <p className="chat-step-hint">
                        {m.images.length > 1
                          ? "Choisissez une proposition, puis générez la légende."
                          : "Générez ensuite la légende, puis enregistrez."}
                      </p>
                      <div className={`chat-grid ${m.format || "feed"}`}>
                        {m.images.map((img) => {
                          const isPick = picked?.msgId === m.id && picked.url === img.url;
                          return (
                            <figure className={`chat-figure ${isPick ? "picked" : ""}`} key={img.url}>
                              <button
                                type="button"
                                className="chat-figure-img"
                                style={{ aspectRatio: ratioOf(m.format) }}
                                title="Choisir cette affiche"
                                onClick={() => setPicked({ msgId: m.id, url: img.url })}
                              >
                                <img src={img.url} alt="" />
                                {isPick ? <span className="chat-picked-badge">Choisie</span> : <span className="chat-pick-hint">Choisir</span>}
                              </button>
                              <div className="chat-figure-tools">
                                <button type="button" className="chat-act" onClick={() => setEditTarget({ url: img.url })}>
                                  ✎ Retoucher
                                </button>
                                <a className="chat-act icon" href={img.url} target="_blank" rel="noreferrer" title="Agrandir" aria-label="Agrandir">
                                  ↗
                                </a>
                              </div>
                            </figure>
                          );
                        })}
                      </div>

                      {picked?.msgId === m.id ? (() => {
                        const img = m.images.find((i) => i.url === picked.url) || m.images[0];
                        if (!img) return null;
                        const cap = caps[img.url] || {};
                        const saved = Boolean(savedUrls[img.url]);
                        const hasCap = Boolean((cap.caption || "").trim());
                        return (
                          <div className="chat-compose-panel">
                            <div className="chat-compose-head">
                              <img src={img.url} alt="" />
                              <div>
                                <strong>Étape 2 · Légende</strong>
                                <small>Texte qui accompagnera l’affiche sur Instagram / Facebook</small>
                              </div>
                              <QualityBadge
                                compact
                                check={img.check}
                                busy={Boolean(checkBusy[img.url])}
                                onRun={() => runImageCheck(img.url, m.ctx || {})}
                              />
                            </div>

                            {!hasCap && !cap.busy && !cap.open ? (
                              <div className="chat-compose-cta">
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  onClick={() => writeCaption(img, m.format)}
                                >
                                  ✨ Générer la légende avec l’IA
                                </button>
                                <button
                                  type="button"
                                  className="btn"
                                  onClick={() => patchCap(img.url, { open: true })}
                                >
                                  Écrire moi-même
                                </button>
                              </div>
                            ) : cap.busy && !hasCap ? (
                              <div className="chat-cap-wait">L’IA écrit la légende…</div>
                            ) : (
                              <div className="chat-cap">
                                <label className="chat-cap-label">Légende</label>
                                <textarea
                                  rows={5}
                                  value={cap.caption || ""}
                                  placeholder="Légende de la publication…"
                                  onChange={(e) => patchCap(img.url, { caption: e.target.value, dirty: true, open: true })}
                                />
                                <label className="chat-cap-label">Hashtags</label>
                                <input
                                  value={cap.hashtags || ""}
                                  placeholder="#Bricodari #Promo #Tunisie"
                                  onChange={(e) => patchCap(img.url, { hashtags: e.target.value, dirty: true, open: true })}
                                />
                                <div className="chat-cap-row">
                                  <button
                                    type="button"
                                    className="chat-act"
                                    disabled={cap.busy}
                                    onClick={() => writeCaption(img, m.format)}
                                  >
                                    ✨ Autre proposition IA
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="chat-compose-save">
                              <div className="chat-compose-save-main">
                                <strong>Étape 3 · Enregistrer</strong>
                                <small>{saved ? "Déjà en brouillon — vous pouvez mettre à jour la légende" : "Réseaux de publication, puis brouillon"}</small>
                                {!saved ? (
                                  <NetworkPicker value={chatNets} onChange={setChatNets} size="sm" />
                                ) : null}
                              </div>
                              {saved ? (
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  disabled={cap.busy || !cap.dirty}
                                  onClick={() => updateSavedCaption(img)}
                                >
                                  {cap.dirty ? "Mettre à jour la légende" : "✓ Déjà enregistrée"}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  disabled={cap.busy}
                                  onClick={async () => {
                                    if (!hasCap) {
                                      if (!window.confirm("Enregistrer sans légende ? Vous pourrez l’ajouter plus tard.")) return;
                                    }
                                    await saveImage(img, m.format);
                                  }}
                                >
                                  Enregistrer en brouillon
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })() : (
                        <p className="chat-step-hint">Cliquez une affiche pour passer à la légende.</p>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            )
          )}

          {busy && pending ? (
            <div className="chat-msg bot">
              <div className="chat-avatar pulse">B</div>
              <div className="chat-bot-body">
                <div className="chat-bot-name">Studio IA</div>
                <p className="chat-bot-text muted">
                  Je crée {pending.count > 1 ? `${pending.count} propositions` : "votre image"}… environ 1 minute.
                </p>
                <div className={`chat-grid ${pending.format}`}>
                  {Array.from({ length: pending.count }).map((_, i) => (
                    <div key={i} className="chat-skeleton" style={{ aspectRatio: ratioOf(pending.format) }} />
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>
      </div>

      <div className="chat-dock">
        <div className="chat-col">
          {error ? <div className="error">{error}</div> : null}

          <div className="chat-box">
            {editTarget || productLabel || styleImgs.length ? (
              <div className="chat-attachments">
                {styleImgs.map((s) => (
                  <span className="chat-attach-chip style" key={s.id}>
                    <img src={s.preview} alt="" />
                    <span>{s.busy ? "Envoi…" : <b>{s.name || "Modèle de style"}</b>}</span>
                    {!s.busy && !s.tpl && s.dataUrl ? (
                      <button type="button" aria-label="Enregistrer dans Mes modèles" title="Enregistrer dans Mes modèles" onClick={() => saveStyleImgAsTemplate(s)}>
                        ☆
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-label="Retirer"
                      onClick={() => setStyleImgs((l) => l.filter((x) => x.id !== s.id))}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {editTarget ? (
                  <span className="chat-attach-chip edit">
                    <img src={editTarget.url} alt="" />
                    <span>
                      <b>Retouche</b> de cette affiche
                    </span>
                    <button type="button" aria-label="Retirer" onClick={() => setEditTarget(null)}>
                      ×
                    </button>
                  </span>
                ) : null}
                {productLabel && !editTarget ? (
                  <span className="chat-attach-chip">
                    {product?.image_url ? <img src={product.image_url} alt="" /> : null}
                    <span>
                      <b>{productLabel}</b>
                      {offer ? ` · ${offer}` : ""}
                    </span>
                    <button
                      type="button"
                      aria-label="Retirer"
                      onClick={() => {
                        setProduct(null);
                        setProductName("");
                        setOffer("");
                      }}
                    >
                      ×
                    </button>
                  </span>
                ) : null}
              </div>
            ) : null}

            {showProduct && !editTarget ? (
              <div className="chat-product-panel">
                <ProductPicker
                  value={productName}
                  onChange={setProductName}
                  selected={product}
                  onPick={async (row) => {
                    if (!row) {
                      setProduct(null);
                      return;
                    }
                    setProduct(row);
                    setShowProduct(false);
                    if (!offer && row.display_price != null) setOffer(`${row.display_price} ${row.currency || "TND"}`);
                    if (row.id && !row.image_url) {
                      try {
                        const media = await api(`/catalog/products/${row.id}/image`);
                        if (media?.image_url) setProduct({ ...row, image_url: media.image_url });
                      } catch {
                        /* ignore */
                      }
                    }
                  }}
                />
                <input
                  value={offer}
                  onChange={(e) => setOffer(e.target.value)}
                  placeholder="Prix à afficher (ex. 140 DT)"
                />
              </div>
            ) : null}

            <textarea
              ref={taRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKey}
              onPaste={onPaste}
              rows={1}
              placeholder={
                editTarget
                  ? "Que faut-il changer ? Ex : prix plus gros, fond plus clair…"
                  : styleImgs.length
                    ? "Décrivez le produit et le prix — l’IA reprendra le style de votre image…"
                    : "Décrivez l’affiche à créer… (vous pouvez coller une image de style)"
              }
            />
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                addStyleFiles(e.target.files);
                e.target.value = "";
              }}
            />

            <div className="chat-toolbar">
              <div className="chat-tools">
                <button
                  type="button"
                  className={`chat-tool ${showProduct ? "on" : ""}`}
                  onClick={() => setShowProduct((v) => !v)}
                  disabled={Boolean(editTarget)}
                  title="Ajouter un produit du catalogue"
                >
                  <span aria-hidden>＋</span> Produit
                </button>
                <div className="chat-settings-wrap">
                  <button
                    type="button"
                    className={`chat-tool ${styleImgs.length || showTemplates ? "on" : ""}`}
                    onClick={openTemplates}
                    title="Choisir un style : importer une image ou utiliser un de vos modèles"
                  >
                    <span aria-hidden>🖼</span> Style{styleImgs.length ? ` (${styleImgs.length})` : ""}
                  </button>
                  {showTemplates ? (
                    <>
                      <div className="chat-pop-backdrop" onClick={() => setShowTemplates(false)} />
                      <div className="chat-pop wide" role="dialog" aria-label="Image de style">
                        <button
                          type="button"
                          className="chat-pop-action"
                          disabled={styleImgs.length >= 3}
                          onClick={() => {
                            setShowTemplates(false);
                            fileRef.current?.click();
                          }}
                        >
                          ⬆ Importer une image de style
                          <small>ou collez une capture avec Ctrl+V dans le champ</small>
                        </button>
                        <div className="chat-pop-title">Mes modèles</div>
                        {templates === null ? (
                          <p className="chat-pop-empty">Chargement…</p>
                        ) : !templates.length ? (
                          <p className="chat-pop-empty">
                            Aucun modèle pour l’instant. Cliquez sur ☆ sous une affiche pour l’enregistrer ici.
                          </p>
                        ) : (
                          <div className="chat-tpl-grid">
                            {templates.map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                className="chat-tpl"
                                disabled={styleImgs.length >= 3}
                                onClick={() => useTemplate(t)}
                                title={t.name}
                              >
                                <img src={t.image_url} alt="" loading="lazy" />
                                <span>{t.name}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="chat-settings-wrap">
                  <button
                    type="button"
                    className={`chat-tool ${showSettings ? "on" : ""}`}
                    onClick={() => setShowSettings((v) => !v)}
                    title="Style, format, nombre d’images, pied de page"
                  >
                    <span aria-hidden>⚙</span> Réglages
                    <em className="chat-tool-sum">
                      {(CHAT_FORMATS.find((f) => f.id === format) || CHAT_FORMATS[0]).label.split(" ")[0]} · {count}
                    </em>
                  </button>
                  {showSettings ? (
                    <>
                      <div className="chat-pop-backdrop" onClick={() => setShowSettings(false)} />
                      <div className="chat-pop" role="dialog" aria-label="Réglages de génération">
                        <label className="chat-pop-row">
                          <span>
                            Style
                            {styleImgs.length ? <small>Remplacé par votre image de style</small> : null}
                          </span>
                          <select
                            value={styleImgs.length ? "auto" : style}
                            onChange={(e) => setStyle(e.target.value)}
                            disabled={Boolean(editTarget) || styleImgs.length > 0}
                          >
                            {CHAT_STYLES.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="chat-pop-row">
                          <span>Format</span>
                          <select value={format} onChange={(e) => setFormat(e.target.value)}>
                            {CHAT_FORMATS.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="chat-pop-row">
                          <span>
                            Propositions
                            <small>Chaque image consomme des crédits</small>
                          </span>
                          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                            {[1, 2, 3, 4].map((n) => (
                              <option key={n} value={n}>
                                {n} image{n > 1 ? "s" : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="chat-pop-row check">
                          <span>
                            Pied de page Bricodari
                            <small>Nom, site et téléphones en bas</small>
                          </span>
                          <input
                            type="checkbox"
                            checked={footer}
                            disabled={Boolean(editTarget)}
                            onChange={(e) => setFooter(e.target.checked)}
                          />
                        </label>
                        <button type="button" className="chat-pop-done" onClick={() => setShowSettings(false)}>
                          OK
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
              <button
                className="chat-send"
                type="button"
                aria-label="Envoyer"
                disabled={busy || !text.trim() || styleImgs.some((s) => s.busy)}
                onClick={() => send()}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              </button>
            </div>
          </div>
          <p className="chat-hint">
            Entrée pour envoyer · Maj+Entrée pour une nouvelle ligne · Relisez toujours le prix et les textes avant d’enregistrer
          </p>
        </div>
      </div>
    </div>
    </div>
  );
}

function TemplatesView({ onUseInChat, onUseInBatch }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState("");
  const fileRef = useRef(null);

  async function load() {
    try {
      setItems((await api("/templates")) || []);
    } catch (err) {
      setItems([]);
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function importFiles(fileList) {
    const files = [...(fileList || [])].filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    setBusy(true);
    setError("");
    try {
      for (const file of files.slice(0, 10)) {
        const { dataUrl } = await fileToDataUrl(file, 1600);
        const name = file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Modèle";
        const row = await api("/templates", { method: "POST", body: JSON.stringify({ name, data_url: dataUrl }) });
        setItems((l) => [row, ...(l || [])]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function rename(t) {
    const name = editName.trim();
    setEditId(null);
    if (!name || name === t.name) return;
    try {
      const row = await api(`/templates/${t.id}`, { method: "PATCH", body: JSON.stringify({ name }) });
      setItems((l) => l.map((x) => (x.id === t.id ? row : x)));
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(t) {
    if (!window.confirm(`Supprimer le modèle « ${t.name} » ?`)) return;
    try {
      await api(`/templates/${t.id}`, { method: "DELETE" });
      setItems((l) => l.filter((x) => x.id !== t.id));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Mes modèles</h1>
          <p>Vos affiches validées et inspirations : l’IA reprend leur style pour les nouvelles affiches</p>
        </div>
        <div className="btn-row">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              importFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? "Import…" : "⬆ Importer un modèle"}
          </button>
        </div>
      </div>
      {error ? <div className="error" style={{ marginBottom: 12 }}>{error}</div> : null}
      {items === null ? (
        <div className="panel empty">Chargement…</div>
      ) : !items.length ? (
        <div className="panel empty">
          <strong>Aucun modèle pour l’instant</strong>
          Importez une affiche que vous aimez, ou cliquez sur ☆ sous une affiche créée dans le Chat.
        </div>
      ) : (
        <div className="tpl-grid">
          {items.map((t) => (
            <div className="tpl-card" key={t.id}>
              <a className="tpl-img" href={t.image_url} target="_blank" rel="noreferrer">
                <img src={t.image_url} alt={t.name} loading="lazy" />
              </a>
              <div className="tpl-body">
                {editId === t.id ? (
                  <input
                    className="tpl-name-input"
                    autoFocus
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onBlur={() => rename(t)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") setEditId(null);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="tpl-name"
                    title="Cliquer pour renommer"
                    onClick={() => {
                      setEditId(t.id);
                      setEditName(t.name);
                    }}
                  >
                    {t.name}
                  </button>
                )}
                <small>{new Date(t.created_at).toLocaleDateString("fr-FR")}</small>
                <div className="tpl-actions">
                  <button className="btn btn-sm btn-primary" type="button" onClick={() => onUseInChat(t)}>
                    Utiliser dans le Chat
                  </button>
                  <button className="btn btn-sm" type="button" onClick={() => onUseInBatch(t)}>
                    Pour une série
                  </button>
                  <button className="icon-btn danger" type="button" title="Supprimer" onClick={() => remove(t)}>
                    🗑
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

const BATCH_STYLES = [
  { id: "prixchoc", label: "Prix choc" },
  { id: "flash", label: "Offre flash" },
  { id: "barre", label: "Prix barré" },
  { id: "auto", label: "Libre" },
];
const BATCH_MAX = 24;

function priceOf(row) {
  return row?.display_price != null ? `${row.display_price} ${row.currency || "TND"}` : "";
}

function BatchView({ seed, onSeedUsed, onSaved }) {
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [chosen, setChosen] = useState([]); // { key, id, name, price, image_url }
  const [templates, setTemplates] = useState([]);
  const [tplId, setTplId] = useState("");
  const [style, setStyle] = useState("prixchoc");
  const [format, setFormat] = useState("feed");
  const [instructions, setInstructions] = useState("");
  const [footer, setFooter] = useState(true);
  const [withCaption, setWithCaption] = useState(true);
  const [withCheck, setWithCheck] = useState(true);
  const [jobs, setJobs] = useState([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [savedAll, setSavedAll] = useState(false);
  const cancelRef = useRef(false);

  useEffect(() => {
    api("/catalog/categories?limit=80").then((r) => setCategories(r || [])).catch(() => setCategories([]));
    api("/templates").then((r) => setTemplates(r || [])).catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    if (!seed) return;
    setTplId(String(seed.id));
    setTemplates((l) => (l.some((t) => t.id === seed.id) ? l : [seed, ...l]));
    onSeedUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  useEffect(() => {
    const term = q.trim();
    const t = setTimeout(
      () => {
        setLoadingList(true);
        api(catalogProductsUrl(term, category, 50))
          .then((rows) => setResults(rows || []))
          .catch(() => setResults([]))
          .finally(() => setLoadingList(false));
      },
      term.length >= 2 ? 250 : 0
    );
    return () => clearTimeout(t);
  }, [q, category]);

  const chosenIds = new Set(chosen.map((c) => c.id));
  const template = templates.find((t) => String(t.id) === String(tplId)) || null;

  function addRows(rows) {
    setChosen((cur) => {
      const have = new Set(cur.map((c) => c.id));
      const next = [...cur];
      for (const r of rows) {
        if (next.length >= BATCH_MAX) break;
        if (have.has(r.id)) continue;
        next.push({
          key: `p-${r.id}`,
          id: r.id,
          name: r.display_name || r.name || "",
          price: priceOf(r),
          image_url: r.image_url || "",
        });
      }
      return next;
    });
  }

  function toggleRow(r) {
    if (chosenIds.has(r.id)) setChosen((c) => c.filter((x) => x.id !== r.id));
    else addRows([r]);
  }

  const setPrice = (key, price) => setChosen((c) => c.map((x) => (x.key === key ? { ...x, price } : x)));
  const patchJob = (key, patch) => setJobs((js) => js.map((j) => (j.key === key ? { ...j, ...patch } : j)));

  async function runJob(job, cfg) {
    patchJob(job.key, { status: "running", error: "" });
    try {
      let photo = job.image_url;
      if (!photo && job.id) {
        try {
          const media = await api(`/catalog/products/${job.id}/image`);
          photo = media?.image_url || "";
        } catch {
          /* sans photo */
        }
      }
      const message =
        `Affiche pour « ${job.name} »${job.price ? ` au prix de ${job.price}` : ""}.` +
        (cfg.instructions ? ` ${cfg.instructions}` : "");
      const data = await api("/generate/chat", {
        method: "POST",
        body: JSON.stringify({
          message,
          style: cfg.template ? "auto" : cfg.style,
          format: cfg.format,
          batch_size: 1,
          product_name: job.name,
          offer_text: job.price,
          product_image: photo || "",
          style_refs: cfg.template ? [cfg.template.image_url] : [],
          footer: cfg.footer,
          history: [],
        }),
      });
      const url = data.images?.[0]?.url;
      if (!url) throw new Error("Aucune image reçue");
      patchJob(job.key, { status: "done", url, check: null, checking: cfg.check });

      const extras = [];
      if (cfg.check) {
        extras.push(
          api("/generate/check", {
            method: "POST",
            body: JSON.stringify({ image_url: url, request: message, product_name: job.name, offer_text: job.price }),
          })
            .then((check) => patchJob(job.key, { check, checking: false }))
            .catch((err) => patchJob(job.key, { check: { failed: true, message: err.message }, checking: false }))
        );
      }
      if (cfg.caption) {
        extras.push(
          api("/generate/copy", {
            method: "POST",
            body: JSON.stringify({
              product_name: job.name,
              offer_text: job.price,
              tone: "promo",
              network: "instagram",
              networks: ["instagram"],
              format: cfg.format,
            }),
          })
            .then((c) => {
              const v = (c.variants || [])[0];
              if (v) patchJob(job.key, { caption: v.caption || "", hashtags: v.hashtags || "" });
            })
            .catch(() => {})
        );
      }
      await Promise.all(extras);
    } catch (err) {
      patchJob(job.key, { status: "error", error: err.message || "Échec" });
    }
  }

  async function launch() {
    if (running || !chosen.length) return;
    const cfg = { style, format, instructions: instructions.trim(), footer, template, caption: withCaption, check: withCheck };
    const n = chosen.length;
    if (
      !window.confirm(
        `Lancer la série : ${n} affiche${n > 1 ? "s" : ""} (1 image chacune).\n\nChaque image consomme des crédits Higgsfield. Continuer ?`
      )
    )
      return;
    setError("");
    setSavedAll(false);
    cancelRef.current = false;
    const list = chosen.map((c) => ({ ...c, status: "queued", url: "", check: null, caption: "", hashtags: "", error: "", saved: false }));
    setJobs(list);
    setRunning(true);
    const queue = [...list];
    const worker = async () => {
      while (queue.length && !cancelRef.current) {
        const job = queue.shift();
        await runJob(job, cfg);
      }
    };
    await Promise.all([worker(), worker()]);
    setRunning(false);
  }

  async function retry(job) {
    const cfg = { style, format, instructions: instructions.trim(), footer, template, caption: withCaption, check: withCheck };
    await runJob(job, cfg);
  }

  async function saveJob(job) {
    const check = job.check && !job.check.failed ? { ...job.check, image_url: job.url } : null;
    const post = await api("/posts", {
      method: "POST",
      body: JSON.stringify({
        product_name: job.name,
        title: job.name,
        offer_text: job.price || "",
        tone: "promo",
        format,
        networks: ["instagram"],
        network: "instagram",
        status: "draft",
        caption: job.caption || "",
        hashtags: job.hashtags || "",
        image_prompt: "",
        quality_check: check,
        image_url: job.url,
        image_urls: [job.url],
      }),
    });
    patchJob(job.key, { saved: true });
    onSaved?.(post);
  }

  async function saveAll() {
    setError("");
    const todo = jobs.filter((j) => j.status === "done" && !j.saved);
    try {
      for (const j of todo) await saveJob(j);
      setSavedAll(true);
    } catch (err) {
      setError(err.message);
    }
  }

  const done = jobs.filter((j) => j.status === "done").length;
  const failed = jobs.filter((j) => j.status === "error").length;
  const savable = jobs.filter((j) => j.status === "done" && !j.saved).length;
  const warnings = jobs.filter((j) => j.check && !j.check.failed && j.check.verdict !== "ok").length;
  const progress = jobs.length ? Math.round(((done + failed) / jobs.length) * 100) : 0;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Série d’affiches</h1>
          <p>Choisissez plusieurs produits : l’IA crée une affiche par produit, avec le même style</p>
        </div>
      </div>
      {error ? <div className="error" style={{ marginBottom: 12 }}>{error}</div> : null}

      <div className="batch-layout">
        <section className="panel batch-card">
          <h3>1 · Produits</h3>
          <div className="batch-filters">
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Toutes les catégories</option>
              {categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
            <input placeholder="Rechercher un produit…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="batch-list-head">
            <span>{loadingList ? "Recherche…" : `${results.length} produit${results.length > 1 ? "s" : ""}`}</span>
            <button type="button" className="linkish" onClick={() => addRows(results)} disabled={!results.length}>
              Tout ajouter
            </button>
          </div>
          <div className="batch-list">
            {results.map((r) => (
              <label key={r.id} className={`batch-row ${chosenIds.has(r.id) ? "on" : ""}`}>
                <input type="checkbox" checked={chosenIds.has(r.id)} onChange={() => toggleRow(r)} />
                {r.image_url ? <img src={r.image_url} alt="" loading="lazy" /> : <span className="batch-noimg" />}
                <span className="batch-row-name">{r.display_name || r.name}</span>
                <span className="batch-row-price">{priceOf(r) || "—"}</span>
              </label>
            ))}
            {!results.length && !loadingList ? <p className="batch-empty">Aucun produit.</p> : null}
          </div>
        </section>

        <section className="panel batch-card">
          <h3>
            2 · Sélection et prix <span className="batch-count">{chosen.length}/{BATCH_MAX}</span>
          </h3>
          {!chosen.length ? (
            <p className="batch-empty">Cochez des produits à gauche. Vous pouvez corriger chaque prix ici.</p>
          ) : (
            <div className="batch-chosen">
              {chosen.map((c) => (
                <div className="batch-chosen-row" key={c.key}>
                  <span className="batch-row-name">{c.name}</span>
                  <input value={c.price} onChange={(e) => setPrice(c.key, e.target.value)} placeholder="Prix (ex. 140 DT)" />
                  <button type="button" className="icon-btn" aria-label="Retirer" onClick={() => setChosen((l) => l.filter((x) => x.key !== c.key))}>
                    ×
                  </button>
                </div>
              ))}
              <button type="button" className="linkish" onClick={() => setChosen([])}>Tout retirer</button>
            </div>
          )}

          <h3 style={{ marginTop: 18 }}>3 · Style et réglages</h3>
          <div className="batch-settings">
            <label>
              <span>Style</span>
              <select value={tplId ? "tpl" : style} disabled={Boolean(tplId)} onChange={(e) => setStyle(e.target.value)}>
                {BATCH_STYLES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
                {tplId ? <option value="tpl">Mon modèle</option> : null}
              </select>
            </label>
            <label>
              <span>Mon modèle</span>
              <select value={tplId} onChange={(e) => setTplId(e.target.value)}>
                <option value="">— style Bricodari intégré —</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Format</span>
              <select value={format} onChange={(e) => setFormat(e.target.value)}>
                {CHAT_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </select>
            </label>
          </div>
          {template ? (
            <div className="batch-tpl">
              <img src={template.image_url} alt="" />
              <span>Toutes les affiches suivront le style de « {template.name} »</span>
            </div>
          ) : null}
          <textarea
            className="batch-instr"
            rows={2}
            placeholder="Consigne commune (optionnel) : ex. fond blanc, ambiance été, ajouter « Livraison gratuite »…"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
          <div className="batch-checks">
            <label><input type="checkbox" checked={footer} onChange={(e) => setFooter(e.target.checked)} /> Pied de page Bricodari</label>
            <label><input type="checkbox" checked={withCheck} onChange={(e) => setWithCheck(e.target.checked)} /> Contrôler prix et textes</label>
            <label><input type="checkbox" checked={withCaption} onChange={(e) => setWithCaption(e.target.checked)} /> Écrire les légendes</label>
          </div>
          <div className="batch-launch">
            <button className="btn btn-primary" type="button" disabled={running || !chosen.length} onClick={launch}>
              {running ? "Génération en cours…" : `Lancer la série (${chosen.length} affiche${chosen.length > 1 ? "s" : ""})`}
            </button>
            {running ? (
              <button className="btn" type="button" onClick={() => { cancelRef.current = true; }}>
                Arrêter
              </button>
            ) : null}
            <small>≈ {chosen.length} image{chosen.length > 1 ? "s" : ""} · crédits Higgsfield · environ 1 min par affiche</small>
          </div>
        </section>
      </div>

      {jobs.length ? (
        <section className="panel batch-results">
          <div className="batch-results-head">
            <div>
              <h3>Résultats</h3>
              <small>
                {done}/{jobs.length} terminée{done > 1 ? "s" : ""}
                {failed ? ` · ${failed} en erreur` : ""}
                {warnings ? ` · ${warnings} à vérifier` : ""}
              </small>
            </div>
            <div className="btn-row">
              <button className="btn btn-primary" type="button" disabled={!savable || running} onClick={saveAll}>
                {savedAll && !savable ? "✓ Tout enregistré" : `Enregistrer tout en brouillon (${savable})`}
              </button>
            </div>
          </div>
          <div className="batch-progress"><span style={{ width: `${progress}%` }} /></div>
          <div className="batch-grid">
            {jobs.map((j) => (
              <div className={`batch-item ${j.status}`} key={j.key}>
                <div className="batch-item-img" style={{ aspectRatio: ratioOf(format) }}>
                  {j.url ? (
                    <a href={j.url} target="_blank" rel="noreferrer"><img src={j.url} alt="" /></a>
                  ) : j.status === "error" ? (
                    <div className="batch-item-err">✗ {j.error}</div>
                  ) : (
                    <div className="chat-skeleton" style={{ height: "100%" }}>
                      <span className="batch-wait">{j.status === "queued" ? "En attente" : "Création…"}</span>
                    </div>
                  )}
                </div>
                <div className="batch-item-body">
                  <strong>{j.name}</strong>
                  <small>{j.price || "—"}</small>
                  {j.url ? (
                    <QualityBadge compact check={j.check} busy={Boolean(j.checking)} />
                  ) : null}
                  <div className="batch-item-actions">
                    {j.status === "done" ? (
                      <button className={`chat-act ${j.saved ? "done" : "strong"}`} type="button" disabled={j.saved} onClick={() => saveJob(j).catch((e) => setError(e.message))}>
                        {j.saved ? "✓ Enregistrée" : "Enregistrer"}
                      </button>
                    ) : null}
                    {(j.status === "done" || j.status === "error") && !running ? (
                      <button className="chat-act" type="button" onClick={() => retry(j)}>↻ Refaire</button>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

/* ───────────────────────── Gestion des comptes ───────────────────────── */

const ROLE_INFO = {
  admin: {
    label: "Administrateur",
    desc: "Accès complet : comptes, réglages, intégrations, suppression de toute publication.",
  },
  editor: {
    label: "Éditeur",
    desc: "Crée des affiches (Chat, Composer), modifie, valide et planifie les publications.",
  },
  viewer: {
    label: "Lecture seule",
    desc: "Consulte le pipeline, le calendrier et les publications sans rien pouvoir modifier.",
  },
};

function roleLabel(r) {
  return ROLE_INFO[r]?.label || r;
}

function genPassword(len = 12) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return [...buf].map((n) => chars[n % chars.length]).join("");
}

function CopyButton({ text, label = "Copier" }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* presse-papiers indisponible */
        }
      }}
    >
      {done ? "✓ Copié" : label}
    </button>
  );
}

function UserFormModal({ target, me, onClose, onSaved }) {
  const isEdit = Boolean(target);
  const isSelf = isEdit && target.id === me.id;
  const [f, setF] = useState({
    full_name: target?.full_name || "",
    email: target?.email || "",
    role: target?.role || "editor",
    is_active: target ? target.is_active : true,
    password: isEdit ? "" : genPassword(),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  async function save() {
    setError("");
    if (!f.email.trim()) return setError("L’email est obligatoire");
    if (!isEdit && f.password.length < 8) return setError("Mot de passe : 8 caractères minimum");
    setBusy(true);
    try {
      if (isEdit) {
        const body = { full_name: f.full_name, email: f.email, role: f.role, is_active: f.is_active };
        const row = await api(`/auth/users/${target.id}`, { method: "PATCH", body: JSON.stringify(body) });
        onSaved(row);
        onClose();
      } else {
        const row = await api("/auth/users", {
          method: "POST",
          body: JSON.stringify({ full_name: f.full_name, email: f.email, role: f.role, password: f.password }),
        });
        onSaved(row);
        setCreated({ email: row.email, password: f.password });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <h3>Compte créé ✓</h3>
          <p>Transmettez ces identifiants à la personne. Le mot de passe ne sera plus affichable ensuite.</p>
          <div className="acc-secret">
            <div><small>Email</small><strong>{created.email}</strong></div>
            <div><small>Mot de passe</small><strong className="mono">{created.password}</strong></div>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <CopyButton text={`Email : ${created.email}\nMot de passe : ${created.password}`} label="Copier les identifiants" />
            <button className="btn btn-primary" type="button" onClick={onClose}>Terminé</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{isEdit ? "Modifier le compte" : "Nouveau compte"}</h3>
        <div className="field">
          <label>Nom complet</label>
          <input value={f.full_name} onChange={(e) => set("full_name", e.target.value)} placeholder="Ex. Sami Ben Ali" autoFocus />
        </div>
        <div className="field">
          <label>Email (identifiant de connexion)</label>
          <input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} placeholder="prenom@bricodari.tn" />
        </div>
        <div className="field">
          <label>Rôle</label>
          <div className="acc-roles">
            {Object.keys(ROLE_INFO).map((r) => (
              <button
                key={r}
                type="button"
                className={`acc-role ${f.role === r ? "on" : ""}`}
                onClick={() => set("role", r)}
              >
                <strong>{ROLE_INFO[r].label}</strong>
                <small>{ROLE_INFO[r].desc}</small>
              </button>
            ))}
          </div>
        </div>
        {!isEdit ? (
          <div className="field">
            <label>Mot de passe initial</label>
            <div className="acc-pass">
              <input className="mono" value={f.password} onChange={(e) => set("password", e.target.value)} />
              <button type="button" className="btn btn-sm" onClick={() => set("password", genPassword())}>↻ Générer</button>
            </div>
          </div>
        ) : (
          <label className="acc-switch">
            <input
              type="checkbox"
              checked={f.is_active}
              disabled={isSelf}
              onChange={(e) => set("is_active", e.target.checked)}
            />
            <span>
              Compte actif
              <small>{isSelf ? "Vous ne pouvez pas désactiver votre propre compte" : "Un compte désactivé ne peut plus se connecter"}</small>
            </span>
          </label>
        )}
        {error ? <div className="error">{error}</div> : null}
        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="btn" type="button" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" type="button" disabled={busy} onClick={save}>
            {busy ? "Enregistrement…" : isEdit ? "Enregistrer" : "Créer le compte"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ResetPasswordModal({ target, onClose }) {
  const [pwd, setPwd] = useState(genPassword());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function apply() {
    if (pwd.length < 8) return setError("Mot de passe : 8 caractères minimum");
    setBusy(true);
    setError("");
    try {
      await api(`/auth/users/${target.id}/reset-password`, { method: "POST", body: JSON.stringify({ password: pwd }) });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Réinitialiser le mot de passe</h3>
        <p>
          Compte : <strong>{target.full_name || target.email}</strong> ({target.email})
        </p>
        <div className="field">
          <label>Nouveau mot de passe</label>
          <div className="acc-pass">
            <input className="mono" value={pwd} disabled={done} onChange={(e) => setPwd(e.target.value)} />
            {done ? null : (
              <button type="button" className="btn btn-sm" onClick={() => setPwd(genPassword())}>↻ Générer</button>
            )}
          </div>
        </div>
        {done ? (
          <div className="ok-note">Mot de passe modifié. Transmettez-le à la personne : il ne sera plus affichable.</div>
        ) : null}
        {error ? <div className="error">{error}</div> : null}
        <div className="btn-row" style={{ marginTop: 14 }}>
          {done ? (
            <>
              <CopyButton text={pwd} label="Copier le mot de passe" />
              <button className="btn btn-primary" type="button" onClick={onClose}>Terminé</button>
            </>
          ) : (
            <>
              <button className="btn" type="button" onClick={onClose}>Annuler</button>
              <button className="btn btn-primary" type="button" disabled={busy} onClick={apply}>
                {busy ? "Application…" : "Appliquer"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function UsersView({ me }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null); // null | "new" | user
  const [resetFor, setResetFor] = useState(null);
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState(null);

  async function load() {
    try {
      setItems((await api("/auth/users")) || []);
    } catch (err) {
      setItems([]);
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function toggleActive(u) {
    setBusyId(u.id);
    setError("");
    try {
      const row = await api(`/auth/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !u.is_active }) });
      setItems((l) => l.map((x) => (x.id === u.id ? { ...x, ...row } : x)));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(u) {
    const extra = u.posts_count ? `\n\nSes ${u.posts_count} publication(s) seront conservées (auteur retiré).` : "";
    if (!window.confirm(`Supprimer définitivement le compte « ${u.full_name || u.email} » ?${extra}`)) return;
    setBusyId(u.id);
    setError("");
    try {
      await api(`/auth/users/${u.id}`, { method: "DELETE" });
      setItems((l) => l.filter((x) => x.id !== u.id));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  function onSaved(row) {
    setItems((l) => {
      const exists = l.some((x) => x.id === row.id);
      return exists ? l.map((x) => (x.id === row.id ? { ...x, ...row } : x)) : [...l, row];
    });
  }

  const needle = q.trim().toLowerCase();
  const rows = (items || []).filter(
    (u) => !needle || `${u.full_name} ${u.email} ${roleLabel(u.role)}`.toLowerCase().includes(needle),
  );
  const counts = (items || []).reduce((a, u) => ({ ...a, [u.role]: (a[u.role] || 0) + 1 }), {});

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Équipe</h1>
          <p>Gérez qui peut se connecter à la plateforme et ce que chacun peut faire</p>
        </div>
        <div className="btn-row">
          <button className="btn btn-primary" type="button" onClick={() => setForm("new")}>
            + Nouveau compte
          </button>
        </div>
      </div>

      <div className="acc-legend">
        {Object.keys(ROLE_INFO).map((r) => (
          <div key={r} className="acc-legend-item">
            <span className={`role-pill ${r}`}>{ROLE_INFO[r].label}</span>
            <b>{counts[r] || 0}</b>
            <small>{ROLE_INFO[r].desc}</small>
          </div>
        ))}
      </div>

      {error ? <div className="error" style={{ marginBottom: 12 }}>{error}</div> : null}

      <div className="posts-toolbar">
        <input
          className="posts-search"
          placeholder="Rechercher un nom, un email, un rôle…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <div className="panel table-wrap">
        {items === null ? (
          <div className="empty">Chargement…</div>
        ) : !rows.length ? (
          <div className="empty"><strong>Aucun compte</strong></div>
        ) : (
          <table className="posts">
            <thead>
              <tr>
                <th>Utilisateur</th>
                <th>Rôle</th>
                <th>Statut</th>
                <th>Publications</th>
                <th>Dernière connexion</th>
                <th style={{ width: 150 }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const self = u.id === me.id;
                return (
                  <tr key={u.id} className={u.is_active ? "" : "acc-off"}>
                    <td>
                      <div className="acc-user">
                        <div className="user-avatar">{(u.full_name || u.email).slice(0, 1).toUpperCase()}</div>
                        <div>
                          <strong>
                            {u.full_name || "—"} {self ? <span className="acc-you">vous</span> : null}
                          </strong>
                          <small>{u.email}</small>
                        </div>
                      </div>
                    </td>
                    <td><span className={`role-pill ${u.role}`}>{roleLabel(u.role)}</span></td>
                    <td>
                      <span className={`badge ${u.is_active ? "published" : "draft"}`}>{u.is_active ? "Actif" : "Désactivé"}</span>
                    </td>
                    <td>{u.posts_count || 0}</td>
                    <td style={{ color: "var(--muted)" }}>
                      {u.last_login_at ? new Date(u.last_login_at + (u.last_login_at.endsWith("Z") ? "" : "Z")).toLocaleString("fr-FR") : "Jamais"}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-btn" title="Modifier" disabled={busyId === u.id} onClick={() => setForm(u)}>✎</button>
                        <button type="button" className="icon-btn" title="Réinitialiser le mot de passe" disabled={busyId === u.id} onClick={() => setResetFor(u)}>🔑</button>
                        <button
                          type="button"
                          className="icon-btn"
                          title={self ? "Vous ne pouvez pas désactiver votre compte" : u.is_active ? "Désactiver" : "Réactiver"}
                          disabled={self || busyId === u.id}
                          onClick={() => toggleActive(u)}
                        >
                          {u.is_active ? "⏸" : "▶"}
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          title={self ? "Vous ne pouvez pas supprimer votre compte" : "Supprimer"}
                          disabled={self || busyId === u.id}
                          onClick={() => remove(u)}
                        >
                          🗑
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {form ? (
        <UserFormModal
          target={form === "new" ? null : form}
          me={me}
          onClose={() => setForm(null)}
          onSaved={onSaved}
        />
      ) : null}
      {resetFor ? <ResetPasswordModal target={resetFor} onClose={() => setResetFor(null)} /> : null}
    </>
  );
}

function ProfileModal({ user, onClose, onUpdated }) {
  const [name, setName] = useState(user.full_name || "");
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [next2, setNext2] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setError("");
    setMsg("");
    const wantsPwd = cur || next || next2;
    if (wantsPwd) {
      if (!cur) return setError("Saisissez votre mot de passe actuel");
      if (next.length < 8) return setError("Nouveau mot de passe : 8 caractères minimum");
      if (next !== next2) return setError("La confirmation ne correspond pas");
    }
    setBusy(true);
    try {
      if (name.trim() !== (user.full_name || "")) {
        const row = await api("/auth/me", { method: "PATCH", body: JSON.stringify({ full_name: name }) });
        onUpdated(row);
      }
      if (wantsPwd) {
        await api("/auth/change-password", {
          method: "POST",
          body: JSON.stringify({ current_password: cur, new_password: next }),
        });
        setCur("");
        setNext("");
        setNext2("");
      }
      setMsg("Modifications enregistrées ✓");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Mon profil</h3>
        <p>
          {user.email} · <span className={`role-pill ${user.role}`}>{roleLabel(user.role)}</span>
        </p>
        <div className="field">
          <label>Nom complet</label>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="acc-sep">Changer le mot de passe (facultatif)</div>
        <div className="field">
          <label>Mot de passe actuel</label>
          <input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
        </div>
        <div className="field-row">
          <div className="field">
            <label>Nouveau mot de passe</label>
            <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div className="field">
            <label>Confirmer</label>
            <input type="password" autoComplete="new-password" value={next2} onChange={(e) => setNext2(e.target.value)} />
          </div>
        </div>
        {error ? <div className="error">{error}</div> : null}
        {msg ? <div className="ok-note">{msg}</div> : null}
        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="btn" type="button" onClick={onClose}>Fermer</button>
          <button className="btn btn-primary" type="button" disabled={busy} onClick={save}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [pageRaw, setPage] = useState("home");
  const [profileOpen, setProfileOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [posts, setPosts] = useState([]);
  const [filter, setFilter] = useState("all");
  const [createSeed, setCreateSeed] = useState(null);
  const [selected, setSelected] = useState(null);
  const [chatSeed, setChatSeed] = useState(null);
  const [batchSeed, setBatchSeed] = useState(null);

  async function loadPosts() {
    const rows = await api("/posts");
    setPosts(rows || []);
    return rows || [];
  }

  useEffect(() => {
    if (!getToken()) {
      setBooting(false);
      return;
    }
    api("/auth/me")
      .then(async (u) => {
        setUser(u);
        await loadPosts();
      })
      .catch(() => setToken(""))
      .finally(() => setBooting(false));
  }, []);

  useEffect(() => {
    function onLogout() {
      setUser(null);
      setSelected(null);
    }
    window.addEventListener("bss:logout", onLogout);
    return () => window.removeEventListener("bss:logout", onLogout);
  }, []);

  useEffect(() => {
    if (!user) return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("social")) setPage("settings");
  }, [user]);

  useEffect(() => {
    setNavOpen(false);
  }, [pageRaw]);

  useEffect(() => {
    if (!navOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [navOpen]);

  if (booting) {
    return (
      <div className="login-page">
        <div className="login-side"><div className="login-card">Chargement</div></div>
      </div>
    );
  }

  if (!user) {
    return (
      <Login
        onSuccess={async (u) => {
          setUser(u);
          await loadPosts();
        }}
      />
    );
  }

  const canEdit = user.role !== "viewer";
  const isAdminUser = user.role === "admin";
  const visibleNav = NAV.filter((n) => !n.hidden && (!n.edit || canEdit) && (!n.admin || isAdminUser));
  const allowedPages = NAV.filter((n) => (!n.edit || canEdit) && (!n.admin || isAdminUser)).map((n) => n.id);
  const page = allowedPages.includes(pageRaw) ? pageRaw : "home";

  function openCreate(seed = null) {
    if (!canEdit) return;
    setCreateSeed(seed);
    setPage("create");
  }

  function openPost(post) {
    setSelected(post);
  }

  async function onPostChanged(updated) {
    setSelected(updated);
    await loadPosts();
  }

  async function onPostsDeleted(ids) {
    if (selected && ids.includes(selected.id)) setSelected(null);
    await loadPosts();
  }

  async function onPostDuplicated(copy) {
    await loadPosts();
    setSelected(copy);
  }

  async function onPostEdited(updated) {
    if (selected && selected.id === updated.id) setSelected(updated);
    await loadPosts();
  }

  return (
    <div className={`layout ${canEdit ? "" : "is-viewer"} ${navOpen ? "nav-open" : ""}`}>
      <header className="mobile-bar">
        <button
          className="mobile-menu-btn"
          type="button"
          aria-expanded={navOpen}
          aria-controls="studio-nav"
          onClick={() => setNavOpen((open) => !open)}
        >
          {navOpen ? "Fermer" : "Menu"}
        </button>
        <div className="mobile-brand">
          <span className="brand-mark">B</span>
          <strong>Social Studio</strong>
        </div>
        {canEdit ? (
          <button className="mobile-create" type="button" onClick={() => setPage("chat")}>
            Nouvelle
          </button>
        ) : <span />}
      </header>
      {navOpen ? (
        <button className="nav-backdrop" type="button" aria-label="Fermer le menu" onClick={() => setNavOpen(false)} />
      ) : null}
      <aside className="sidebar" id="studio-nav">
        <div className="brand">
          <div className="brand-mark">B</div>
          <div>
            <div className="brand-name">Social Studio</div>
            <div className="brand-sub">Bricodari · Affiches</div>
          </div>
        </div>
        {canEdit ? (
          <button className="nav-create" type="button" onClick={() => setPage("chat")}>
            <Icon name="plus" /> Nouvelle affiche
          </button>
        ) : null}
        <nav className="nav">
          {NAV_GROUPS.map((group) => {
            const items = visibleNav.filter((n) => n.group === group.id);
            if (!items.length) return null;
            return (
              <div className="nav-group" key={group.id}>
                {group.label ? <div className="nav-group-label">{group.label}</div> : null}
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={item.hint}
                    className={page === item.id ? "active" : ""}
                    onClick={() => setPage(item.id)}
                  >
                    <Icon name={item.icon} />
                    <span className="nav-text">
                      <span>{item.label}</span>
                      <small>{item.hint}</small>
                    </span>
                  </button>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <RemindersBell
            onOpenPost={(p) => {
              const full = posts.find((x) => x.id === p.id);
              if (full) openPost(full);
              else if (p.id) api(`/posts/${p.id}`).then(openPost).catch(() => {});
            }}
          />
          <button className="user-chip user-chip-btn" type="button" title="Mon profil" onClick={() => setProfileOpen(true)}>
            <div className="user-avatar">{(user.full_name || user.email).slice(0, 1).toUpperCase()}</div>
            <div>
              <strong style={{ fontSize: 13 }}>{user.full_name || "Utilisateur"}</strong>
              <small>{roleLabel(user.role)} · Mon profil</small>
            </div>
          </button>
          <button className="linkish" type="button" onClick={() => { setToken(""); setUser(null); }}>
            Se déconnecter
          </button>
        </div>
      </aside>

      <main className="main">
        {page === "home" && (
          <HomeView
            posts={posts}
            user={user}
            onCreate={() => openCreate()}
            onChat={() => setPage("chat")}
            onOpenTemplate={(brief) => openCreate(brief)}
            onGo={setPage}
            onOpen={openPost}
          />
        )}
        {page === "create" && (
          <CreateView
            key={JSON.stringify(createSeed) + "-create"}
            initialBrief={createSeed}
            onSaved={async (_post, go) => {
              await loadPosts();
              setCreateSeed(null);
              setPage(go || "pipeline");
            }}
          />
        )}
        {page === "chat" && (
          <ChatView onSaved={loadPosts} seed={chatSeed} onSeedUsed={() => setChatSeed(null)} />
        )}
        {page === "batch" && (
          <BatchView seed={batchSeed} onSeedUsed={() => setBatchSeed(null)} onSaved={loadPosts} />
        )}
        {page === "templates" && (
          <TemplatesView
            onUseInChat={(t) => {
              setChatSeed({ templates: [t] });
              setPage("chat");
            }}
            onUseInBatch={(t) => {
              setBatchSeed(t);
              setPage("batch");
            }}
          />
        )}
        {page === "pipeline" && <PipelineView posts={posts} onOpen={openPost} />}
        {page === "posts" && (
          <PostsView
            posts={posts}
            onRefresh={loadPosts}
            filter={filter}
            setFilter={setFilter}
            onOpen={openPost}
            isAdmin={user?.role === "admin"}
            onDeleted={onPostsDeleted}
            onDuplicated={onPostDuplicated}
            onSaved={onPostEdited}
          />
        )}
        {page === "library" && <LibraryView posts={posts} onOpen={openPost} />}
        {page === "calendar" && <CalendarView posts={posts} onOpen={openPost} onRefresh={loadPosts} />}
        {page === "queue" && (
          <QueueView
            onOpen={(p) => {
              const full = posts.find((x) => x.id === p.id);
              if (full) openPost(full);
              else api(`/posts/${p.id}`).then(openPost).catch(() => {});
            }}
          />
        )}
        {page === "users" && <UsersView me={user} />}
        {page === "settings" && <SettingsView />}
      </main>

      {profileOpen ? (
        <ProfileModal user={user} onClose={() => setProfileOpen(false)} onUpdated={(u) => setUser((x) => ({ ...x, ...u }))} />
      ) : null}

      {selected ? (
        <PostDrawer
          post={selected}
          posts={posts}
          onClose={() => setSelected(null)}
          onChanged={onPostChanged}
          isAdmin={user?.role === "admin"}
          onDeleted={onPostsDeleted}
          onDuplicated={onPostDuplicated}
        />
      ) : null}
    </div>
  );
}
