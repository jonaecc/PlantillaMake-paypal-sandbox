import { produccion } from "../../aislamiento.mjs";
import { getStore } from "@netlify/blobs";
import { configurar } from "../../tienda.mjs";
import { vender } from "../../vender.mjs";
export const config = { path: "/api/venta", rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip","domain"] } };

async function venta(req) {
  if (!["prueba","produccion"].includes(globalThis.Netlify?.env?.get("VENTAS"))) return vender(req, null, { get: () => undefined });
  const store=getStore({ name: "compras", consistency: "strong" });
  return vender(req,store,await configurar(store,Netlify.env));
}

export default async (req, context) => {
  if (!produccion(req, context)) return new Response(null, {status:503, headers:{"Cache-Control":"no-store"}});
  const r = await venta(req, context);
  r.headers.set("X-Content-Type-Options","nosniff");
  r.headers.set("X-Frame-Options","DENY");
  r.headers.set("Strict-Transport-Security","max-age=31536000");
  r.headers.set("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  return r;
};
