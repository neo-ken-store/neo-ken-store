function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/catalog") {
      if (!env.DB) {
        return jsonResponse({ error: "Database binding DB belum terpasang" }, 500);
      }

      try {
        if (request.method === "GET") {
          const { results } = await env.DB
            .prepare("SELECT * FROM products ORDER BY created_at DESC")
            .all();
          return jsonResponse({ products: results || [] });
        }

        if (request.method === "POST") {
          const authHeader = request.headers.get("x-admin-key") || "";
          if (!env.ADMIN_KEY || authHeader !== env.ADMIN_KEY) {
            return jsonResponse({ error: "Akses admin ditolak" }, 401);
          }

          const body = await request.json();
          const id = String(body.id || "").trim() || crypto.randomUUID();
          const name = String(body.name || "").trim();
          const price = Number(body.price || 0);
          const region = String(body.region || "Global").trim();
          const stock = String(body.stock || "Tersedia").trim();
          const players = String(body.players || "").trim();
          const image = String(body.image || "").trim();
          const images = JSON.stringify(
            Array.isArray(body.images) ? body.images : (image ? [image] : [])
          );
          const description = String(body.description || "").trim();
          const extraInfo = String(body.extra_info ?? body.extraInfo ?? "").trim();

          if (!name) {
            return jsonResponse({ error: "Nama produk wajib diisi" }, 400);
          }

          const existing = await env.DB
            .prepare("SELECT created_at FROM products WHERE id = ?1")
            .bind(id)
            .first();

          const createdAt = existing?.created_at
            ? Number(existing.created_at)
            : Number(body.created_at || Date.now());

          await env.DB
            .prepare(
              `INSERT INTO products (
                 id, name, price, region, stock, players, image, images, description, extra_info, created_at
               ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
               ON CONFLICT(id) DO UPDATE SET
                 name = excluded.name,
                 price = excluded.price,
                 region = excluded.region,
                 stock = excluded.stock,
                 players = excluded.players,
                 image = excluded.image,
                 images = excluded.images,
                 description = excluded.description,
                 extra_info = excluded.extra_info`
            )
            .bind(id, name, price, region, stock, players, image, images, description, extraInfo, createdAt)
            .run();

          return jsonResponse({ ok: true, id }, 201);
        }

        return jsonResponse({ error: "Method tidak diizinkan" }, 405);
      } catch (err) {
        return jsonResponse({ error: err.message || "Terjadi kesalahan server" }, 500);
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not found", { status: 404 });
  },
};
