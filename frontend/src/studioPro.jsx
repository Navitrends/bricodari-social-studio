import { useEffect, useMemo, useState } from "react";
import { api } from "./api";

export const NET_COLORS = {
  instagram: "#c13584",
  facebook: "#1877f2",
  tiktok: "#111111",
};

export const DELIVERY_LABELS = {
  queued: { label: "En file", cls: "queued" },
  publishing: { label: "Envoi…", cls: "publishing" },
  published: { label: "Publié", cls: "published" },
  failed: { label: "Échec", cls: "failed" },
  cancelled: { label: "Annulé", cls: "cancelled" },
};

export function placementLabel(p) {
  return (
    {
      feed: "Feed",
      story: "Stories",
      reel: "Reels",
      video: "Vidéo",
      fil: "Fil",
    }[p] || p
  );
}

export function networkLabelFr(n) {
  return { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" }[n] || n;
}

/** Aperçu créa dans cadres Feed 1:1 / Story·Reel 9:16 */
export function PlacementPreview({ imageUrl, caption }) {
  const [tab, setTab] = useState("feed");
  if (!imageUrl) return null;
  const frames = [
    { id: "feed", label: "Feed 1:1", ratio: "1 / 1" },
    { id: "story", label: "Stories 9:16", ratio: "9 / 16" },
    { id: "reel", label: "Reels 9:16", ratio: "9 / 16" },
  ];
  const cur = frames.find((f) => f.id === tab) || frames[0];
  return (
    <div className="place-preview">
      <div className="place-preview-tabs">
        {frames.map((f) => (
          <button key={f.id} type="button" className={tab === f.id ? "on" : ""} onClick={() => setTab(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <div className={`place-preview-frame ${tab}`} style={{ aspectRatio: cur.ratio }}>
        <img src={imageUrl} alt="" />
        {tab !== "feed" && caption ? <div className="place-preview-cap">{caption.slice(0, 80)}{caption.length > 80 ? "…" : ""}</div> : null}
      </div>
      <p className="place-preview-hint">Même créa recadrée comme sur Meta — vérifiez le prix et le logo dans chaque format.</p>
    </div>
  );
}

export function DeliveryPanel({ postId, deliveries: initial, onChanged, embedded = true }) {
  const [rows, setRows] = useState(initial || []);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setRows(initial || []);
  }, [initial, postId]);

  async function refresh() {
    try {
      const data = await api(`/posts/${postId}/deliveries`);
      setRows(data || []);
      onChanged?.(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function sync() {
    setBusy("sync");
    setError("");
    try {
      const data = await api(`/posts/${postId}/deliveries/sync`, { method: "POST" });
      setRows(data || []);
      onChanged?.(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function retry(id) {
    setBusy(id);
    setError("");
    try {
      const row = await api(`/deliveries/${id}/retry`, { method: "POST" });
      setRows((l) => l.map((x) => (x.id === id ? row : x)));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  const body = (
    <>
      {error ? <div className="error">{error}</div> : null}
      {!rows.length ? (
        <p className="drawer-net-hint">Aucune cible en file — cliquez « Générer la file » ou programmez la diffusion.</p>
      ) : (
        <div className="delivery-list">
          {rows.map((d) => {
            const meta = DELIVERY_LABELS[d.status] || { label: d.status, cls: "" };
            return (
              <div className={`delivery-row ${meta.cls}`} key={d.id}>
                <span className="delivery-net" style={{ "--net": NET_COLORS[d.network] || "#64748b" }}>
                  {networkLabelFr(d.network)} · {placementLabel(d.placement)}
                </span>
                <span className={`delivery-badge ${meta.cls}`}>{meta.label}</span>
                {d.status === "failed" ? (
                  <button type="button" className="btn btn-sm" disabled={busy === d.id} onClick={() => retry(d.id)}>
                    {busy === d.id ? "…" : "Retry"}
                  </button>
                ) : null}
                {d.last_error ? <small className="delivery-err">{d.last_error}</small> : null}
              </div>
            );
          })}
        </div>
      )}
      <div className="btn-row" style={{ marginTop: 8 }}>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={refresh}>Actualiser</button>
        <button type="button" className="btn btn-sm" disabled={busy === "sync"} onClick={sync}>
          {busy === "sync" ? "Sync…" : "Générer la file"}
        </button>
      </div>
    </>
  );

  if (embedded) return <div className="delivery-panel-inner">{body}</div>;
  return <section className="drawer-copy delivery-panel"><h3>Statut par réseau</h3>{body}</section>;
}

export function CommentsThread({ postId }) {
  const [items, setItems] = useState(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      setItems((await api(`/posts/${postId}/comments`)) || []);
    } catch (err) {
      setItems([]);
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [postId]);

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const row = await api(`/posts/${postId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: text.trim() }),
      });
      setItems((l) => [...(l || []), row]);
      setText("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="drawer-copy comments-thread">
      <h3>Commentaires internes</h3>
      {error ? <div className="error">{error}</div> : null}
      <div className="comments-list">
        {items === null ? (
          <p className="drawer-net-hint">Chargement…</p>
        ) : !items.length ? (
          <p className="drawer-net-hint">Aucun commentaire — thread d’équipe (invisible sur les réseaux).</p>
        ) : (
          items.map((c) => (
            <div className="comment-item" key={c.id}>
              <strong>{c.author_name}</strong>
              <small>{new Date(c.created_at).toLocaleString("fr-FR")}</small>
              <p>{c.body}</p>
            </div>
          ))
        )}
      </div>
      <div className="comment-compose">
        <textarea
          rows={2}
          value={text}
          placeholder="Note interne pour l’équipe…"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !text.trim()} onClick={send}>
          {busy ? "…" : "Envoyer"}
        </button>
      </div>
    </section>
  );
}

export function CarouselEditor({ urls = [], onChange, disabled }) {
  const list = urls.length ? urls : [];

  function move(i, dir) {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  function remove(i) {
    onChange(list.filter((_, idx) => idx !== i));
  }

  async function addFiles(fileList) {
    const files = [...(fileList || [])].filter((f) => f.type.startsWith("image/")).slice(0, 10 - list.length);
    if (!files.length) return;
    const added = [];
    for (const file of files) {
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      // Stockage local durable (dossier modèles / uploads)
      const row = await api("/templates", {
        method: "POST",
        body: JSON.stringify({
          name: `Slide ${list.length + added.length + 1}`,
          data_url: dataUrl,
        }),
      });
      if (row?.image_url) added.push(row.image_url);
    }
    if (added.length) onChange([...list, ...added].slice(0, 10));
  }

  return (
    <section className="drawer-copy carousel-editor">
      <div className="drawer-copy-head">
        <h3>Carrousel / album ({list.length}/10)</h3>
      </div>
      <p className="drawer-net-hint">Comme Meta : 2 à 10 slides. La 1ʳᵉ est la couverture.</p>
      <div className="carousel-slides">
        {list.map((url, i) => (
          <div className="carousel-slide" key={`${i}-${url.slice(0, 24)}`}>
            <img src={url} alt={`Slide ${i + 1}`} />
            <span className="carousel-idx">{i + 1}</span>
            {!disabled ? (
              <div className="carousel-actions">
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button type="button" disabled={i === list.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button type="button" onClick={() => remove(i)}>×</button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {!disabled && list.length < 10 ? (
        <label className="btn btn-sm carousel-add">
          + Ajouter des slides
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      ) : null}
    </section>
  );
}

export function QueueView({ onOpen, embedded = false }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  async function load() {
    try {
      const data = await api("/queue");
      setItems(data.items || []);
    } catch (err) {
      setItems([]);
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  const list = (
    <>
      {error ? <div className="error">{error}</div> : null}
      {items === null ? (
        <div className="empty-inline">Chargement…</div>
      ) : !items.length ? (
        <div className="empty-inline">
          <strong>File vide</strong>
          <span>Rien en attente de diffusion</span>
        </div>
      ) : (
        <div className={`queue-list ${embedded ? "queue-list-compact" : ""}`}>
          {items.map((it) => (
            <button
              type="button"
              className="queue-card"
              key={it.id}
              onClick={() => it.post_id && onOpen?.({ id: it.post_id })}
            >
              {it.image_url ? <img src={it.image_url} alt="" /> : <div className="feed-ph" />}
              <div>
                <strong>{it.post_title || `Publication #${it.post_id}`}</strong>
                <span style={{ color: NET_COLORS[it.network] || "#64748b", fontWeight: 700 }}>
                  {networkLabelFr(it.network)} · {placementLabel(it.placement)}
                </span>
                <small>
                  {it.when_label} · {DELIVERY_LABELS[it.status]?.label || it.status}
                </small>
                {it.last_error ? <em className="queue-err">{it.last_error}</em> : null}
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <div className="cal-delivery-queue">
        <div className="section-head">
          <h2>File de diffusion</h2>
          <button className="btn btn-sm" type="button" onClick={load}>↻</button>
        </div>
        <p className="cal-queue-hint">Par réseau · emplacement</p>
        {list}
      </div>
    );
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>File d’attente</h1>
          <p>Publications planifiées par réseau et emplacement</p>
        </div>
        <button className="btn" type="button" onClick={load}>Actualiser</button>
      </div>
      <div className="panel">{list}</div>
    </>
  );
}

const REMINDER_META = {
  validate: { icon: "✓", title: "À valider", tone: "warn" },
  publish_soon: { icon: "⚡", title: "Publication proche", tone: "accent" },
  due_today: { icon: "📅", title: "Prévu aujourd’hui", tone: "info" },
  delivery_failed: { icon: "!", title: "Échec de diffusion", tone: "danger" },
};

export function RemindersBell({ onOpenPost }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const data = await api("/reminders");
      setItems(data.items || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    function onDoc(e) {
      if (!e.target.closest?.(".reminders-wrap")) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const groups = useMemo(() => {
    const map = {};
    items.forEach((it) => {
      const k = it.type || "due_today";
      (map[k] ||= []).push(it);
    });
    return map;
  }, [items]);

  return (
    <div className="reminders-wrap">
      <button
        type="button"
        className={`reminders-btn ${open ? "open" : ""} ${items.length ? "has-items" : ""}`}
        onClick={() => {
          setOpen((v) => !v);
          load();
        }}
        aria-expanded={open}
        aria-label="Notifications"
      >
        <span className="reminders-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" />
            <path d="M10 20a2 2 0 0 0 4 0" />
          </svg>
        </span>
        <span className="reminders-btn-text">
          <strong>Notifications</strong>
          <small>{items.length ? `${items.length} à traiter` : "À jour"}</small>
        </span>
        {items.length ? <span className="reminders-count">{items.length > 9 ? "9+" : items.length}</span> : null}
      </button>

      {open ? (
        <div className="reminders-pop" role="dialog" aria-label="Centre de notifications">
          <div className="reminders-pop-head">
            <div>
              <strong>Centre de notifications</strong>
              <small>{loading ? "Actualisation…" : items.length ? `${items.length} alerte${items.length > 1 ? "s" : ""}` : "Rien en attente"}</small>
            </div>
            <button type="button" className="reminders-close" onClick={() => setOpen(false)} aria-label="Fermer">×</button>
          </div>

          {!items.length ? (
            <div className="reminders-empty">
              <div className="reminders-empty-ico" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" />
                  <path d="M10 20a2 2 0 0 0 4 0" />
                  <path d="M9 12.5l2 2 4-4" />
                </svg>
              </div>
              <strong>Tout est calme</strong>
              <p>Pas de validation urgente ni de publication dans l’heure. Revenez plus tard ou consultez le pipeline.</p>
            </div>
          ) : (
            <div className="reminders-body">
              {Object.keys(groups).map((type) => {
                const meta = REMINDER_META[type] || REMINDER_META.due_today;
                return (
                  <div className="reminders-group" key={type}>
                    <div className={`reminders-group-label tone-${meta.tone}`}>
                      <span>{meta.icon}</span> {meta.title}
                    </div>
                    {groups[type].map((it, i) => (
                      <button
                        type="button"
                        className={`reminder-item tone-${meta.tone}`}
                        key={`${type}-${i}`}
                        onClick={() => {
                          if (it.post?.id) onOpenPost?.(it.post);
                          setOpen(false);
                        }}
                      >
                        {it.post?.image_url ? (
                          <img className="reminder-thumb" src={it.post.image_url} alt="" />
                        ) : (
                          <span className={`reminder-dot tone-${meta.tone}`}>{meta.icon}</span>
                        )}
                        <span className="reminder-copy">
                          <strong>{it.post?.title || meta.title}</strong>
                          <small>{it.message}</small>
                        </span>
                        <span className="reminder-go">→</span>
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function BrandKitPanel() {
  const [kit, setKit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api("/brand-kit").then(setKit).catch((e) => setError(e.message));
  }, []);

  function set(k, v) {
    setKit((s) => ({ ...s, [k]: v }));
  }

  async function save() {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const { id, updated_at, ...body } = kit;
      const row = await api("/brand-kit", { method: "PUT", body: JSON.stringify(body) });
      setKit(row);
      setMsg("Kit de marque enregistré — l’IA devra le respecter.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!kit) return <div className="panel">{error || "Chargement du kit de marque…"}</div>;

  return (
    <div className="panel brand-kit-panel">
      <h2>Kit de marque</h2>
      <p className="drawer-net-hint">Couleurs, logo et pied de page figés — l’IA ne doit pas les inventer.</p>
      <div className="field-row">
        <div className="field">
          <label>Marque</label>
          <input value={kit.brand_name || ""} onChange={(e) => set("brand_name", e.target.value)} />
        </div>
        <div className="field">
          <label>Accroche</label>
          <input value={kit.tagline || ""} onChange={(e) => set("tagline", e.target.value)} />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label>Couleur primaire</label>
          <input type="color" value={kit.primary_color || "#d4480b"} onChange={(e) => set("primary_color", e.target.value)} />
        </div>
        <div className="field">
          <label>Secondaire</label>
          <input type="color" value={kit.secondary_color || "#111111"} onChange={(e) => set("secondary_color", e.target.value)} />
        </div>
        <div className="field">
          <label>Accent</label>
          <input type="color" value={kit.accent_color || "#ffffff"} onChange={(e) => set("accent_color", e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label>Pied de page obligatoire</label>
        <textarea rows={2} value={kit.footer_line || ""} onChange={(e) => set("footer_line", e.target.value)} />
      </div>
      <div className="field">
        <label>Règles pour l’IA</label>
        <textarea rows={3} value={kit.rules || ""} onChange={(e) => set("rules", e.target.value)} />
      </div>
      <div className="field">
        <label>URL logo</label>
        <input value={kit.logo_url || ""} onChange={(e) => set("logo_url", e.target.value)} placeholder="/uploads/… ou https://…" />
      </div>
      {error ? <div className="error">{error}</div> : null}
      {msg ? <div className="ok-note">{msg}</div> : null}
      <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
        {busy ? "Enregistrement…" : "Enregistrer le kit"}
      </button>
    </div>
  );
}

export function LegalFields({ post, onSave, disabled }) {
  const [f, setF] = useState({
    offer_ends_at: post.offer_ends_at ? toLocal(post.offer_ends_at) : "",
    price_ttc: post.price_ttc !== false,
    stock_note: post.stock_note || "",
    legal_mentions: post.legal_mentions || "",
  });
  const [busy, setBusy] = useState(false);

  function toLocal(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  async function save() {
    setBusy(true);
    try {
      await onSave({
        offer_ends_at: f.offer_ends_at ? new Date(f.offer_ends_at).toISOString() : null,
        price_ttc: f.price_ttc,
        stock_note: f.stock_note,
        legal_mentions: f.legal_mentions,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="drawer-copy">
      <h3>Mentions légales / promo</h3>
      <div className="field">
        <label>Fin de l’offre</label>
        <input type="datetime-local" disabled={disabled} value={f.offer_ends_at} onChange={(e) => setF((s) => ({ ...s, offer_ends_at: e.target.value }))} />
      </div>
      <label className="acc-switch">
        <input type="checkbox" disabled={disabled} checked={f.price_ttc} onChange={(e) => setF((s) => ({ ...s, price_ttc: e.target.checked }))} />
        <span>Prix TTC</span>
      </label>
      <div className="field">
        <label>Stock / disponibilité</label>
        <input disabled={disabled} value={f.stock_note} onChange={(e) => setF((s) => ({ ...s, stock_note: e.target.value }))} placeholder="Ex. Dans la limite des stocks" />
      </div>
      <div className="field">
        <label>Mentions légales</label>
        <textarea disabled={disabled} rows={2} value={f.legal_mentions} onChange={(e) => setF((s) => ({ ...s, legal_mentions: e.target.value }))} placeholder="Offre valable …" />
      </div>
      {!disabled ? (
        <button type="button" className="btn btn-sm" disabled={busy} onClick={save}>
          {busy ? "…" : "Enregistrer les mentions"}
        </button>
      ) : null}
    </section>
  );
}

export function ExportPackButton({ postId }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const token = localStorage.getItem("bss_token");
      const res = await fetch(`/api/posts/${postId}/export.zip`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `bricodari-post-${postId}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      window.alert(err.message || "Export impossible");
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className="btn btn-sm" disabled={busy} onClick={run}>
      {busy ? "Export…" : "⬇ Export PNG pack"}
    </button>
  );
}
