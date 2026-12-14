// Un enlace público por producto. Cada intento tiene su propia referencia y precio.
import { randomUUID } from "node:crypto";
export const productos = { turnos: "Turnos", pedidos: "Pedidos", clases: "Clases", ropa: "Ropa", alquileres: "Alquileres", ordenes: "Órdenes" };
const json = (datos, status = 200) => Response.json(datos, { status, headers: { "cache-control": "no-store" } });
export async function vender(req, store, env, enviar = fetch) {
  const url = new URL(req.url);
  const accion = url.searchParams.get("accion");
  const sitio = (env.get("SITE_URL") || "").replace(/\/+$/, "");
  const token = env.get("MP_ACCESS_TOKEN");
  const modo = env.get("VENTAS");
  const habilitado = token && /^https:\/\/[^/]+$/.test(sitio) && ["prueba","produccion"].includes(modo);
  const recurso = k => env.get("DRIVE_" + k.toUpperCase()) || "";
  const precio = k => Number(env.get("PRECIO_" + k.toUpperCase()));
  const activo = k => !!habilitado && Number.isSafeInteger(precio(k)) && precio(k) > 0 && /^https:\/\/drive\.google\.com\//.test(recurso(k));
  async function mp(path, datos) {
    const r = await enviar("https://api.mercadopago.com" + path, {
      method: datos ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: datos ? JSON.stringify(datos) : undefined,
    });
    if (!r.ok) throw Error("No se pudo consultar Mercado Pago");
    return r.json();
  }
  try {
    if (accion === "catalogo" && req.method === "GET") {
      return json(Object.fromEntries(Object.keys(productos).map(k => [k, activo(k) ? precio(k) : null])));
    }
    if (!habilitado) return json({ error: "Las ventas todavía no están habilitadas." }, 503);
    if (accion === "comprar" && req.method === "POST") {
      const k = url.searchParams.get("app");
      if (!Object.hasOwn(productos, k) || !activo(k)) return json({ error: "Esta app aún no está en venta." }, 400);
      const ref = randomUUID(), volver = sitio + "/?compra=" + ref;
      const monto = precio(k);
      const pref = await mp("/checkout/preferences", {
        items: [{ id:k, title:"Plantilla web de " + productos[k] + " + guía de instalación", quantity:1, currency_id:"ARS", unit_price:monto }],
        external_reference:ref,
        back_urls:{ success:volver, pending:volver, failure:volver },
        auto_return:"approved",
        payment_methods:{ excluded_payment_types:[{id:"ticket"},{id:"atm"}] }
      });
      const link = modo === "prueba" ? pref.sandbox_init_point : pref.init_point;
      if (!link || !pref.id) throw Error("Preferencia incompleta");
      await store.setJSON(ref, { k, monto, modo, preferencia:pref.id, fecha:new Date().toISOString() });
      return json({ ref, link });
    }
    if (accion === "estado" && req.method === "GET") {
      const ref = url.searchParams.get("compra");
      if (!/^[0-9a-f-]{36}$/.test(ref)) return json({ error:"Compra inválida." }, 400);
      const venta = await store.get(ref,{type:"json"});
      if (!venta || venta.modo !== modo) return json({ error:"No encontramos esta compra." },404);
      const { k, monto } = venta;
      const id = url.searchParams.get("pago");
      const pagos = /^\d{1,24}$/.test(id) ? [await mp("/v1/payments/" + id)] :
        (await mp("/v1/payments/search?sort=date_created&criteria=desc&external_reference=" + ref)).results;
      const propios = pagos.filter(p => p.external_reference === ref && p.currency_id === "ARS" &&
        p.live_mode === (modo === "produccion") && Number(p.transaction_amount) === monto);
      const ok = propios.find(p => p.status === "approved" && Number(p.transaction_amount_refunded || 0) === 0);
      if (!ok) return json({ app:k, estado:propios[0]?.status || "pending" });
      if (modo === "prueba") return json({ app:k, estado:"prueba" });
      if (!/^https:\/\/drive\.google\.com\//.test(recurso(k))) return json({ error:"Pago aprobado. Contactá al vendedor para recibir el archivo." },503);
      return json({ app:k, estado:"approved", descarga:recurso(k) });
    }
    return json({error:"Operación no disponible."},404);
  } catch { return json({error:"No pudimos consultar la operación. Volvé a intentar en unos instantes."},502); }
}
