import { produccion } from "../../aislamiento.mjs";
import { configurar } from "../../tienda.mjs";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { vender } from "../../vender.mjs";

export const config = {path:"/api/mp/webhook"};

export function firmado(req, clave) {
  const id = new URL(req.url).searchParams.get("data.id");
  const solicitud = req.headers.get("x-request-id");
  const partes = (req.headers.get("x-signature") || "").split(",").map(x=>x.trim().split("="));
  const {ts,v1} = Object.fromEntries(partes);
  if (!clave || !solicitud || !/^\d{1,24}$/.test(id) || !/^\d+$/.test(ts) || !/^[a-f0-9]{64}$/i.test(v1)) return false;
  const firma = createHmac("sha256",clave).update("id:"+id+";request-id:"+solicitud+";ts:"+ts+";").digest();
  return timingSafeEqual(firma,Buffer.from(v1,"hex"));
}

async function webhook(req) {
  if (req.method!=="POST") return new Response(null,{status:405});
  const env = globalThis.Netlify?.env;
  if (!["prueba","produccion"].includes(env?.get("VENTAS")) || !env.get("MP_WEBHOOK_SECRET")) return new Response(null,{status:503});
  const url = new URL(req.url);
  if (url.searchParams.get("type")!=="payment") return new Response(null,{status:204});
  if (!firmado(req,env.get("MP_WEBHOOK_SECRET"))) return new Response(null,{status:401});
  const store = getStore({name:"compras",consistency:"strong"});
  return vender(req,store,await configurar(store,env),fetch,true);
}

export default async (req, context) => {
  if (!produccion(req, context)) return new Response(null, {status:503, headers:{"Cache-Control":"no-store"}});
  const r = await webhook(req, context);
  r.headers.set("X-Content-Type-Options","nosniff");
  r.headers.set("X-Frame-Options","DENY");
  r.headers.set("Strict-Transport-Security","max-age=31536000");
  r.headers.set("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  return r;
};
