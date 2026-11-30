// Cloudflare Pages Function: /api/catalog
// Publik (GET): membaca daftar produk & pengaturan kontak dari Cloudflare D1
// Admin (POST/PUT/DELETE): memerlukan header x-admin-key yang cocok dengan secret ADMIN_KEY

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function isAuthorized(request, env) {
  if (!env.ADMIN_KEY) return false;
  const key = request.headers.get("x-admin-key") || "";
  return key.length > 0 && key === env.ADMIN_KEY;
}

export async function onRequestGet({ env }) {
  if (!env.DB) {
    return json({ ok: false, mode: "local", error: "Database D1 (binding DB) belum dikonfigurasi." }, 503);
  }
  try {
    const { results: rows } = await env.DB.prepare(
      "SELECT id, name, price, region, stock, players, image, images, description, extra_info, created_at FROM products ORDER BY created_at DESC"
    ).all();

    const products = (rows || []).map(r => {
      let imgs = [];
      try { imgs = JSON.parse(r.images || "[]"); } catch { imgs = []; }
      return {
        id: r.id,
        name: r.name,
        price: Number(r.price) || 0,
        region: r.region,
        stock: r.stock || "Tersedia",
        players: r.players || "",
        image: r.image || "",
        images: Array.isArray(imgs) ? imgs : [],
        description: r.description || "",
        extraInfo: r.extra_info || "",
        createdAt: r.created_at
      };
    });

    const { results: setRows } = await env.DB.prepare("SELECT key, value FROM settings").all();
    const settings = { wa: "", fb: "" };
    for (const s of (setRows || [])) {
      if (s.key === "wa" || s.key === "fb") settings[s.key] = s.value;
    }

    return json({ ok: true, mode: "cloud", products, settings });
  } catch (err) {
    return json({ ok: false, error: err.message || "Gagal memuat database." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, error: "Binding DB belum aktif." }, 503);
  if (!isAuthorized(request, env)) return json({ ok: false, error: "Unauthorized: PIN / Admin Key salah." }, 401);

  try {
    const body = await request.json();

    if (body.action === "verify") {
      return json({ ok: true });
    }

    if (body.action === "save_settings") {
      const wa = String(body.wa || "").trim();
      const fb = String(body.fb || "").trim();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO settings (key, value) VALUES ('wa', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(wa),
        env.DB.prepare("INSERT INTO settings (key, value) VALUES ('fb', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(fb)
      ]);
      return json({ ok: true });
    }

    if (body.action === "save_product") {
      const p = body.product || {};
      const id = String(p.id || crypto.randomUUID());
      const name = String(p.name || "").trim();
      const price = Number(p.price) || 0;
      const region = String(p.region || "").trim();
      const stock = p.stock === "Terjual" ? "Terjual" : "Tersedia";
      const players = String(p.players || "").trim();
      const image = String(p.image || "").trim();
      const images = JSON.stringify(Array.isArray(p.images) ? p.images : []);
      const description = String(p.description || "").trim();
      const extraInfo = String(p.extraInfo || "").trim();
      const createdAt = Number(p.createdAt) || Date.now();

      if (!name || !region) {
        return json({ ok: false, error: "Nama akun dan region wajib diisi." }, 400);
      }

      await env.DB.prepare(`
        INSERT INTO products (id, name, price, region, stock, players, image, images, description, extra_info, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          price = excluded.price,
          region = excluded.region,
          stock = excluded.stock,
          players = excluded.players,
          image = excluded.image,
          images = excluded.images,
          description = excluded.description,
          extra_info = excluded.extra_info
      `).bind(id, name, price, region, stock, players, image, images, description, extraInfo, createdAt).run();

      return json({ ok: true, id });
    }

    if (body.action === "delete_product") {
      const id = String(body.id || "").trim();
      if (!id) return json({ ok: false, error: "ID produk tidak valid." }, 400);
      await env.DB.prepare("DELETE FROM products WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }

    return json({ ok: false, error: "Aksi tidak dikenali." }, 400);
  } catch (err) {
    return json({ ok: false, error: err.message || "Terjadi kesalahan server." }, 500);
  }
}
