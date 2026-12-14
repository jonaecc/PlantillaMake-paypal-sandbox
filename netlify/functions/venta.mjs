import { getStore } from "@netlify/blobs";
import { vender } from "../../vender.mjs";
export const config = { path: "/api/venta", rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip","domain"] } };

const habilitarVentas = false;

export default function venta(req) {
  if (!habilitarVentas || !globalThis.Netlify?.env?.get("VENTAS")) return vender(req, null, { get: () => undefined });
  return vender(req, getStore({ name: "compras", consistency: "strong" }), Netlify.env);
}
