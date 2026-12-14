import { useEffect, useMemo, useState } from "react";
import { api } from "./api";

export const NET_COLORS = {
  instagram: "#c13584",
  facebook: "#1877f2",
  tiktok: "#111111",
  pinterest: "#e60023",
  tumblr: "#36465d",
  reddit: "#ff4500",
};

export const DELIVERY_LABELS = {
  queued: { label: "En attente", cls: "queued" },
  publishing: { label: "En attente", cls: "queued" },
  published: { label: "Publié", cls: "published" },
  failed: { label: "Échec", cls: "failed" },
  manual: { label: "En attente", cls: "queued" },
  cancelled: { label: "Annulé", cls: "cancelled" },
};

export function deliveryView(row) {
  const failed = row?.status === "failed";
  const published = row?.status === "published";
  const label = row?.status_label || DELIVERY_LABELS[row?.status]?.label || "En attente";
  const cls = published ? "published" : failed ? "failed" : "queued";
  return {
    label,
    cls,
    reason: failed ? (row.reason || row.last_error || "L’envoi a échoué, sans détail renvoyé par le réseau.") : "",
    url: row?.external_url || "",
    linkMissing: Boolean(row?.link_missing || (published && !row?.external_url)),
  };
}

export function groupDeliveriesByNetwork(rows) {
  const active = (rows || []).filter((d) => d.status !== "cancelled");
  const order = [];
  const map = {};
  for (const row of active) {
    if (!map[row.network]) {
      map[row.network] = [];
      order.push(row.network);
    }
    map[row.network].push(row);
  }
  return order.map((network) => {
    const items = map[network];
    const failed = items.some((d) => d.status === "failed");
    const published = items.length > 0 && items.every((d) => d.status === "published");
    const status = failed ? "failed" : published ? "published" : "waiting";
    const label = failed ? "Échec" : published ? "Publié" : "En attente";
    const urls = items.map((d) => d.external_url).filter(Boolean);
    const reasons = items
      .filter((d) => d.status === "failed")
      .map((d) => deliveryView(d).reason)
      .filter(Boolean);
    return { network, items, status, label, urls, reasons };
  });
}

export const BLOG_NET_IDS = ["tumblr", "reddit"];

export function placementLabel(p) {
  return (
    {
      feed: "Feed",
      story: "Stories",
      reel: "Reels",
      video: "Vidéo",
      fil: "Fil",
      pin: "Épingle",
      photo: "Photo",
      link: "Lien",
      post: "Publication",
      answer: "Réponse",
    }[p] || p
  );
}

export function networkLabelFr(n) {
  return {
    instagram: "Instagram",
    facebook: "Facebook",
    tiktok: "TikTok",
    pinterest: "Pinterest",
    tumblr: "Tumblr",
    reddit: "Reddit",
  }[n] || n;
}

const VIDEO_MOTIONS = [
  { id: "push_in", label: "Zoom lent" },
  { id: "orbit", label: "Rotation" },
  { id: "light_sweep", label: "Reflet lumière" },
  { id: "float", label: "Flottement" },
];

const BLOG_NETWORKS = ["tumblr", "reddit"];

function needsBlogContent(post) {
  const nets = post?.networks?.length
    ? post.networks
    : String(post?.network || "").split(",").map((s) => s.trim());
  return Boolean(post?.blog_body || nets.some((n) => BLOG_NETWORKS.includes(n)));
}

/** Contenu long pour Tumblr et Reddit */
export function BlogPanel({ post, disabled = false, onChanged }) {
  const [open, setOpen] = useState(() => needsBlogContent(post));
  const [title, setTitle] = useState(post.blog_title || "");
  const [body, setBody] = useState(post.blog_body || "");
  const [tags, setTags] = useState(post.blog_tags || "");
  const [community, setCommunity] = useState(post.blog_community || "");
  const [site, setSite] = useState(post.site_url || "https://bricodari.tn");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    setTitle(post.blog_title || "");
    setBody(post.blog_body || "");
    setTags(post.blog_tags || "");
    setCommunity(post.blog_community || "");
    setSite(post.site_url || "https://bricodari.tn");
    if (needsBlogContent(post)) setOpen(true);
  }, [post.id, post.blog_title, post.blog_body, post.blog_tags, post.blog_community, post.site_url, post.network, (post.networks || []).join(",")]);

  async function save(extra = {}) {
    setBusy("save");
    setError("");
    try {
      const updated = await api(`/posts/${post.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          blog_title: title.trim(),
          blog_body: body.trim(),
          blog_tags: tags.trim(),
          blog_community: community.trim(),
          site_url: site.trim(),
          ...extra,
        }),
      });
      onChanged?.(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function generate() {
    setBusy("ai");
    setError("");
    try {
      const updated = await api(`/posts/${post.id}/blog`, { method: "POST", body: "{}" });
      onChanged?.(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  function packText() {
    const lines = [title.trim(), "", body.trim()];
    if (site.trim()) lines.push("", `Lien : ${site.trim()}`);
    if (tags.trim()) lines.push(`Tags : ${tags.trim()}`);
    if (community.trim()) lines.push(`Communauté / blog : ${community.trim()}`);
    return lines.join("\n").trim();
  }

  async function copyPack(kind) {
    const text = packText();
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      ok = document.execCommand("copy");
      area.remove();
    }
    if (!ok) {
      setError("Copie impossible dans ce navigateur");
      return;
    }
    setError("");
    setCopied(kind);
    setTimeout(() => setCopied(""), 1800);
  }

  if (!open) {
    return (
      <section className="drawer-copy blog-panel">
        <div className="drawer-copy-head">
          <h3>Contenu blog</h3>
          <button type="button" className="btn btn-sm" disabled={disabled} onClick={() => setOpen(true)}>
            Préparer Tumblr / Reddit
          </button>
        </div>
        <p className="drawer-net-hint">Ces pages demandent un titre et un texte long, pas seulement l’affiche.</p>
      </section>
    );
  }

  return (
    <section className="drawer-copy blog-panel">
      <div className="drawer-copy-head">
        <h3>Contenu blog</h3>
        <div className="btn-row">
          <button type="button" className="btn btn-sm" disabled={disabled || busy === "ai"} onClick={generate}>
            {busy === "ai" ? "Rédaction…" : "✨ Rédiger avec l’IA"}
          </button>
        </div>
      </div>
      <p className="drawer-net-hint">Pour Tumblr et Reddit. L’affiche illustre ; le texte porte le message.</p>
      <div className="field">
        <label>Titre</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={disabled} placeholder="Titre de l’article ou de la question" />
      </div>
      <div className="field">
        <label>Texte long</label>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={disabled} rows={7} placeholder="Article Tumblr ou publication Reddit…" />
      </div>
      <div className="field-row">
        <div className="field">
          <label>Tags</label>
          <input value={tags} onChange={(e) => setTags(e.target.value)} disabled={disabled} placeholder="Bricodari, chauffage, Tunisie" />
        </div>
        <div className="field">
          <label>Communauté / blog</label>
          <input value={community} onChange={(e) => setCommunity(e.target.value)} disabled={disabled} placeholder="r/… ou nom du blog Tumblr" />
        </div>
      </div>
      <div className="field">
        <label>Lien vers le site</label>
        <input value={site} onChange={(e) => setSite(e.target.value)} disabled={disabled} placeholder="https://bricodari.tn/…" />
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-primary btn-sm" disabled={disabled || busy === "save"} onClick={() => save()}>
          {busy === "save" ? "Enregistrement…" : "Enregistrer le contenu blog"}
        </button>
        <button type="button" className="btn btn-sm" disabled={!body.trim()} onClick={() => copyPack("blog")}>
          {copied === "blog" ? "Copié" : "Copier pour Tumblr / Reddit"}
        </button>
      </div>
      {error ? <div className="error">{error}</div> : null}
    </section>
  );
}

/** Animation de l'affiche en clip Reel / TikTok (Higgsfield image-to-video) */
export function VideoPanel({ post, disabled = false, onChanged }) {
  const [motion, setMotion] = useState("push_in");
  const [duration, setDuration] = useState(5);
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const processing = post.video_status === "processing";

  useEffect(() => {
    if (!processing) return undefined;
    let alive = true;
    const t = setInterval(async () => {
      try {
        const updated = await api(`/posts/${post.id}/video`);
        if (alive && updated.video_status !== "processing") onChanged?.(updated);
      } catch (err) {
        if (alive) setError(err.message);
      }
    }, 6000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [processing, post.id]);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const updated = await api(`/posts/${post.id}/video`, {
        method: "POST",
        body: JSON.stringify({ motion, duration, prompt: extra }),
      });
      onChanged?.(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Supprimer cette vidéo ?")) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api(`/posts/${post.id}/video`, { method: "DELETE" });
      onChanged?.(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!post.image_url) return null;

  return (
    <section className="drawer-copy video-panel">
      <div className="drawer-copy-head">
        <h3>Vidéo Reel / TikTok</h3>
        {post.video_url && !processing ? (
          <div className="btn-row">
            <a className="btn btn-sm" href={post.video_url} download target="_blank" rel="noreferrer">
              Télécharger
            </a>
            <button type="button" className="btn btn-sm" disabled={busy || disabled} onClick={remove}>
              Supprimer
            </button>
          </div>
        ) : null}
      </div>

      {post.video_url && !processing ? (
        <video className="video-player" src={post.video_url} controls loop playsInline poster={post.image_url} />
      ) : null}

      {processing ? (
        <div className="video-progress">
          <span className="video-spinner" />
          <div>
            <strong>Animation en cours…</strong>
            <small>1 à 3 minutes — vous pouvez fermer, la vidéo continue.</small>
          </div>
        </div>
      ) : (
        <>
          <p className="drawer-net-hint">
            {post.video_url ? "Refaire avec un autre mouvement :" : "Animez l’affiche en clip court pour Reels et TikTok."}
          </p>
          <div className="chip-row">
            {VIDEO_MOTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`chip ${motion === m.id ? "on" : ""}`}
                disabled={disabled}
                onClick={() => setMotion(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="chip-row" style={{ marginTop: 8 }}>
            {[5, 10].map((d) => (
              <button
                key={d}
                type="button"
                className={`chip ${duration === d ? "on" : ""}`}
                disabled={disabled}
                onClick={() => setDuration(d)}
              >
                {d} s
              </button>
            ))}
          </div>
          <input
            className="video-extra"
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder="Précision optionnelle (ex. étincelles autour de la perceuse)"
            disabled={disabled}
          />
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || disabled} onClick={start}>
              {busy ? "Envoi…" : post.video_url ? "Regénérer la vidéo" : "🎬 Animer en vidéo"}
            </button>
          </div>
          <small className="video-note">Les textes et prix peuvent bouger légèrement — vérifiez avant publication.</small>
        </>
      )}

      {post.video_status === "failed" && post.video_error ? <div className="error">{post.video_error}</div> : null}
      {error ? <div className="error">{error}</div> : null}
    </section>
  );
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

/** Récapitulatif « Ce qui part » : affiche (image + légende) vs blog (texte long). */
export function DiffusionPlan({ post, networks, onGoTab }) {
  const nets = networks || [];
  const posterNets = nets.filter((n) => !BLOG_NET_IDS.includes(n));
  const blogNets = [...nets.filter((n) => BLOG_NET_IDS.includes(n))];

  const hasImage = Boolean(post.image_url);
  const hasCaption = Boolean((post.caption || "").trim());
  const checks = [
    { label: "Titre", ok: Boolean((post.blog_title || "").trim()) },
    { label: "Texte long", ok: Boolean((post.blog_body || "").trim()) },
    { label: "Tags", ok: Boolean((post.blog_tags || "").trim()), optional: true },
    { label: "Lien site", ok: Boolean((post.site_url || "").trim()), optional: true },
  ];
  if (blogNets.includes("reddit")) {
    checks.push({ label: "Communauté (subreddit)", ok: Boolean((post.blog_community || "").trim()) });
  }
  const blogBlocking = checks.some((c) => !c.ok && !c.optional);

  const Mark = ({ ok, optional }) => (
    <span className={`plan-mark ${ok ? "ok" : optional ? "opt" : "ko"}`}>{ok ? "✓" : optional ? "–" : "!"}</span>
  );

  return (
    <div className="diffusion-plan">
      {posterNets.length ? (
        <div className="plan-card">
          <h4>Affiche · {posterNets.map(networkLabelFr).join(", ")}</h4>
          <ul>
            <li><Mark ok={hasImage} /> Image de l’affiche</li>
            <li><Mark ok={hasCaption} /> Légende</li>
          </ul>
        </div>
      ) : null}
      {blogNets.length ? (
        <div className="plan-card">
          <h4>Blog / réponse · {blogNets.map(networkLabelFr).join(", ")}</h4>
          <ul>
            {blogNets.includes("tumblr") ? <li><Mark ok={hasImage} /> Image jointe (Tumblr)</li> : null}
            {checks.map((c) => (
              <li key={c.label}><Mark ok={c.ok} optional={c.optional} /> {c.label}</li>
            ))}
          </ul>
          {blogBlocking ? (
            <button type="button" className="btn btn-sm" onClick={() => onGoTab?.("content")}>
              Compléter dans l’onglet Textes
            </button>
          ) : null}
        </div>
      ) : (
        <p className="drawer-net-hint">
          Pas de contenu blog : ajoutez Tumblr ou Reddit pour diffuser aussi un texte long.
        </p>
      )}
    </div>
  );
}

export function DeliveryPanel({ postId, deliveries: initial, embedded = true }) {
  const [rows, setRows] = useState(initial || []);
  const [error, setError] = useState("");

  useEffect(() => {
    setRows(initial || []);
  }, [initial, postId]);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const data = await api(`/posts/${postId}/deliveries`);
        if (!stop) setRows(data || []);
      } catch (err) {
        if (!stop) setError(err.message);
      }
    }
    load();
    const timer = setInterval(load, 20000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [postId]);

  const groups = groupDeliveriesByNetwork(rows);
  const body = (
    <>
      {error ? <div className="error">{error}</div> : null}
      {!groups.length ? (
        <p className="drawer-net-hint">La file se crée toute seule dès que la date est choisie.</p>
      ) : (
        <div className="delivery-list">
          {groups.map((group) => {
            const cls = group.status === "failed" ? "failed" : group.status === "published" ? "published" : "queued";
            return (
              <div className={`delivery-row delivery-net-card ${cls}`} key={group.network}>
                <span className="delivery-net" style={{ "--net": NET_COLORS[group.network] || "#64748b" }}>
                  {networkLabelFr(group.network)}
                  <small className="delivery-places">
                    {group.items.map((d) => placementLabel(d.placement)).join(" · ")}
                  </small>
                </span>
                <span className={`delivery-badge ${cls}`}>{group.label}</span>
                {group.urls.length ? (
                  <span className="delivery-links">
                    {group.items.filter((d) => d.external_url).map((d) => (
                      <a key={d.id} className="delivery-link" href={d.external_url} target="_blank" rel="noreferrer">
                        Voir le post{group.items.length > 1 ? ` · ${placementLabel(d.placement)}` : ""}
                      </a>
                    ))}
                  </span>
                ) : group.status === "published" ? (
                  <small className="delivery-err">Publié, mais le réseau n’a pas renvoyé le lien. Sans ce lien, la mise en ligne ne peut pas être prouvée.</small>
                ) : null}
                {group.reasons.length ? (
                  <small className="delivery-err">{group.reasons.join(" ")}</small>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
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
                  {it.when_label} · {deliveryView(it).label}
                </small>
                {deliveryView(it).reason ? <em className="queue-err">{deliveryView(it).reason}</em> : null}
                {it.external_url ? (
                  <a href={it.external_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                    Voir le post
                  </a>
                ) : null}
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
          <h2>Statut par réseau</h2>
        </div>
        <p className="cal-queue-hint">En attente, publié ou échec</p>
        {list}
      </div>
    );
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Statut par réseau</h1>
          <p>En attente, publié, ou échec avec la raison</p>
        </div>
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
