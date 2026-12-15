import { getStore } from "@netlify/blobs";
import { configurar } from "../../tienda.mjs";
import { vender } from "../../vender.mjs";
export const config = { path: "/api/venta", rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip","domain"] } };

export default async function venta(req) {
  if (!["prueba","produccion"].includes(globalThis.Netlify?.env?.get("VENTAS"))) return vender(req, null, { get: () => undefined });
  const store=getStore({ name: "compras", consistency: "strong" });
  return vender(req,store,await configurar(store,Netlify.env));
}
