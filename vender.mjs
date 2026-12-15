// Un enlace público por producto. Cada intento tiene su propia referencia y precio.
import { entregar,pruebaAviso } from "./entrega.mjs";
import { randomUUID } from "node:crypto";
export const productos = { turnos: "Turnos", pedidos: "Pedidos", clases: "Clases", ropa: "Ropa", alquileres: "Alquileres", ordenes: "Órdenes" };
const json = (datos, status = 200) => Response.json(datos, { status, headers: { "cache-control": "no-store" } });
function coincide(p,venta,ref,vendedor) {
  const entorno = !!vendedor && String(p.collector_id)===vendedor &&
    (venta.modo==="produccion" ? p.live_mode===true : venta.modo==="prueba");
  return entorno && p.external_reference===ref && p.currency_id==="ARS" &&
    Number(p.transaction_amount)===venta.monto;
}
function aprobado(p) {
  return p.status==="approved" && Number(p.transaction_amount_refunded||0)===0;
}
export async function vender(req, store, env, enviar = fetch, notificacion = false, crearTransporte, ensayo = false, soloConsulta = false) {
  const url = new URL(req.url);
  const accion = url.searchParams.get("accion");
  const sitio = (env.get("SITE_URL") || "").replace(/\/+$/, "");
  const token = env.get("MP_ACCESS_TOKEN");
  const modo = env.get("VENTAS");
  const listoProduccion = modo!=="produccion" ||
    !!(env.get("MP_WEBHOOK_SECRET") && env.get("GMAIL_USER") && env.get("GMAIL_APP_PASSWORD"));
  const habilitado = token && /^https:\/\/[^/]+$/.test(sitio) &&
    ["prueba","produccion"].includes(modo) && listoProduccion;
  const recurso = k => env.get("DRIVE_" + k.toUpperCase()) || "";
  const precio = k => Number(env.get("PRECIO_" + k.toUpperCase()));
  const activo = k => !!habilitado && env.get("PAUSA_"+k.toUpperCase())!=="si" && Number.isSafeInteger(precio(k)) && precio(k) > 0 && /^https:\/\/drive\.google\.com\//.test(recurso(k));
  async function mp(path, datos) {
    const r = await enviar("https://api.mercadopago.com" + path, {
      method: datos ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: datos ? JSON.stringify(datos) : undefined,
    });
    if (!r.ok) throw Error("No se pudo consultar Mercado Pago");
    return r.json();
  }
  async function vendedorActivo(venta) {
    // Las compras de prueba anteriores al cambio no guardaban el vendedor verificado.
    if (venta?.vendedor) return venta.vendedor;
    const cuenta=await mp("/users/me");
    if(!Array.isArray(cuenta.tags))return;
    const prueba=cuenta.tags.includes("test_user");
    if (cuenta.id && (modo==="prueba" ? prueba : modo==="produccion" && !prueba)) return String(cuenta.id);
  }
  try {
    if (accion === "catalogo" && req.method === "GET") {
      return json({...Object.fromEntries(Object.keys(productos).map(k => [k, activo(k) ? precio(k) : null])),
        _modo:habilitado?modo:"pausa"});
    }
    if (!habilitado) return json({ error: "Las ventas todavía no están habilitadas." }, 503);
    if (accion === "comprar" && req.method === "POST") {
      const k = url.searchParams.get("app");
      if (!Object.hasOwn(productos, k) || !activo(k)) return json({ error: "Esta app aún no está en venta." }, 400);
      let cliente;
      try { cliente = await req.json(); } catch {}
      if(!ensayo && (cliente?.precio!==precio(k) || cliente?.modo!==modo)){
        return json({error:"Cambió el precio o el modo de venta. Guardá tu diseño y recargá la página para revisar el importe antes de continuar."},409);
      }
      const nombre = typeof cliente?.nombre === "string" ? cliente.nombre.trim() : "";
      const email = typeof cliente?.email === "string" ? cliente.email.trim() : "";
      if (!nombre || nombre.length>80 || /[\r\n]/.test(nombre) || email.length>254 ||
          !/^[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(email)) {
        return json({error:"Revisá el nombre y el correo de entrega."},400);
      }
      const vendedor=await vendedorActivo();
      if (!vendedor) {
        return json({error:"La credencial de Mercado Pago no corresponde al modo de venta. Compra bloqueada."},503);
      }
      const ref = randomUUID(), volver = sitio + "/?compra=" + ref;
      const monto = precio(k);
      const pref = await mp("/checkout/preferences", {
        items: [{ id:k, title:"Plantilla web de " + productos[k] + " + guía de instalación", quantity:1, currency_id:"ARS", unit_price:monto }],
        external_reference:ref,
        notification_url:sitio+"/api/mp/webhook",
        back_urls:{ success:volver, pending:volver, failure:volver },
        ...(ensayo?{}:{auto_return:"approved"}),
        payment_methods:{ excluded_payment_types:[{id:"ticket"},{id:"atm"}] }
      });
      // Checkout Pro usa init_point también con vendedores de prueba.
      const link = pref.init_point;
      const destino = new URL(link);
      if (!pref.id || !["https://www.mercadopago.com.ar","https://www.mercadopago.com"].includes(destino.origin)
          || String(pref.collector_id)!==vendedor) {
        return json({error:"No pudimos validar el destino de la compra."},502);
      }
      await store.setJSON(ref, { k, monto, modo, vendedor, ...(modo==="produccion" ? {nombre,email} : {ensayo}), preferencia:pref.id, fecha:new Date().toISOString() });
      return json({ ref, link });
    }
    if (notificacion && req.method === "POST") {
      const id = url.searchParams.get("data.id");
      if (!/^\d+$/.test(id)) return json({},400);
      const pago = await mp("/v1/payments/"+id);
      const ref = pago.external_reference;
      if (!/^[0-9a-f-]{36}$/.test(ref)) return json({});
      const venta = await store.get(ref,{type:"json"});
      if (!venta || venta.modo!==modo || !coincide(pago,venta,ref,await vendedorActivo(venta)) || !aprobado(pago)) return json({});
      await store.setJSON("webhook/"+ref,{fecha:new Date().toISOString(),pago:String(pago.id)},{onlyIfNew:true});
      await entregar(store,env,ref,venta,pago,productos[venta.k],recurso(venta.k),crearTransporte);
      if (venta.ensayo && modo==="prueba") {
        await pruebaAviso(store,env,ref,venta,productos[venta.k],recurso(venta.k),crearTransporte);
      }
      return json({ok:true});
    }
    if (accion === "estado" && req.method === "GET") {
      const ref = url.searchParams.get("compra");
      if (!/^[0-9a-f-]{36}$/.test(ref)) return json({ error:"Compra inválida." }, 400);
      const venta = await store.get(ref,{type:"json"});
      if (!venta || venta.modo !== modo) return json({ error:"No encontramos esta compra." },404);
      const { k, monto } = venta;
      if (modo==="prueba" && venta.ensayo && !soloConsulta) {
        const aviso=await store.get("webhook/"+ref,{type:"json"});
        return json({app:k,monto,estado:aviso?"prueba":"pending",ensayo:true});
      }
      const id = url.searchParams.get("pago");
      const pagos = /^\d{1,24}$/.test(id) ? [await mp("/v1/payments/" + id)] :
        (await mp("/v1/payments/search?sort=date_created&criteria=desc&external_reference=" + ref)).results;
      const vendedor=await vendedorActivo(venta);
      const propios=pagos.filter(p=>coincide(p,venta,ref,vendedor));
      const ok=propios.find(aprobado);
      if (!propios.length && pagos.some(p=>p.external_reference===ref)) {
        return json({app:k,estado:"sin_validar"});
      }
      if (soloConsulta) {
        const p=ok||propios[0];
        const estado=!p?"sin_pago":ok?"approved":Number(p.transaction_amount_refunded)>0?"refunded":p.status;
        return json({estado,pago:p?.id?String(p.id):null});
      }
      if (!ok) return json({ app:k, estado:propios[0]?.transaction_amount_refunded>0 ? "refunded" : propios[0]?.status || "pending" });
      // La descarga web funciona aunque Gmail esté temporalmente fuera de servicio.
      try { await entregar(store,env,ref,venta,ok,productos[k],recurso(k),crearTransporte); }
      catch { console.warn("Entrega pendiente de revisión"); }
      const resumen={app:k,monto,marca:env.get("MARCA")||"Mi App Fácil",soporte:env.get("SOPORTE")||""};
      if (modo === "prueba") return json({ ...resumen, estado:"prueba" });
      if (!/^https:\/\/drive\.google\.com\//.test(recurso(k))) return json({ error:"Pago aprobado. Contactá al vendedor para recibir el archivo." },503);
      return json({ ...resumen, estado:"approved", descarga:recurso(k) });
    }
    return json({error:"Operación no disponible."},404);
  } catch { return json({error:"No pudimos consultar la operación. Volvé a intentar en unos instantes."},502); }
}
