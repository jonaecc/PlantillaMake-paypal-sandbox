import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";
import { pruebaPropietario } from "../../entrega.mjs";
import { vender, productos } from "../../vender.mjs";
export const config = { path: "/api/venta", rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip","domain"] } };

export default async function venta(req) {
  if (globalThis.Netlify?.env?.get("VENTAS") !== "prueba") return vender(req, null, { get: () => undefined });
  const store=getStore({ name: "compras", consistency: "strong" });
  const url=new URL(req.url);
  if (req.method==="POST" && url.searchParams.get("accion")==="prueba-propietario") {
    // Solo la operación de prueba autorizada. El destinatario nunca viene del navegador.
    const ref=req.headers.get("x-compra") || "";
    if (createHash("sha256").update(ref).digest("hex")!=="be332418999da7855630b58c3498bf337323a408fd6638d815d38bd85b35e6a1") return new Response(null,{status:403});
    url.search=new URLSearchParams({accion:"estado",compra:ref});
    const estado=await vender(new Request(url),store,Netlify.env);
    const compra=await estado.json();
    if (compra.estado!=="prueba" || compra.app!=="turnos") return Response.json({correo:"sin confirmar"},{status:409});
    const registro=await store.get(ref,{type:"json"});
    const link=Netlify.env.get("DRIVE_TURNOS");
    if (createHash("sha256").update((link||"").split("?")[0]).digest("hex")!=="b5fa2e1aece2bf43f366b6736040bddf08d1092a213333e8293ba18a21576377") return Response.json({correo:"verificar carpeta"},{status:409});
    try {
      const correo=await pruebaPropietario(store,Netlify.env,ref,registro,productos.turnos,link);
      return Response.json({correo});
    } catch {
      return Response.json({correo:"revisar configuración o registro"},{status:503});
    }
  }
  return vender(req,store,Netlify.env);
}
