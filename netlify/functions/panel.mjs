import { produccion } from "../../aislamiento.mjs";
import {getStore} from "@netlify/blobs";
import {acceso} from "../../acceso.mjs";
import {administrar} from "../../panel.mjs";

export const config={path:"/api/panel",rateLimit:{windowLimit:60,windowSize:60,aggregateBy:["ip","domain"]}};
async function panel(req,context){
  const env=globalThis.Netlify?.env;
  const clave=env?.get("ADMIN_TOKEN");
  const responder=(datos,status=200,cookie)=>Response.json(datos,{status,headers:{...(cookie?{"Set-Cookie":cookie}:{}),"Cache-Control":"private, no-store"}});
  if(req.method!=="POST")return responder({},405);
  if(!clave || clave.trim().length<16)return responder({error:"ConfigurÃ¡ ADMIN_TOKEN en Netlify con al menos 16 caracteres y volvÃ© a desplegar."},503);
  if(req.headers.get("x-panel")!=="tienda")return responder({error:"IngresÃ¡ al panel."},401);
  try{
    const d=await req.json();
    const auth=await acceso(req,getStore({name:"acceso-panel",consistency:"strong"}),clave,d,context.ip,Date.now(),env.get("SESSION_SECRET") || "");
    if(auth.datos)return responder(auth.datos,auth.status,auth.cookie);
    const store=getStore({name:"compras",consistency:"strong"});
    const resultado=await administrar(store,env,d);
    return responder({...resultado,doble:auth.doble,recuperar:auth.recuperar},200,auth.cookie);
  }catch{
    return responder({error:"No se pudo completar la operaciÃ³n. ActualizÃ¡ el panel para comprobar el resultado."},500);
  }
}

export default async (req, context) => {
  if (!produccion(req, context)) return new Response(null, {status:503, headers:{"Cache-Control":"no-store"}});
  const r = await panel(req, context);
  r.headers.set("X-Content-Type-Options","nosniff");
  r.headers.set("X-Frame-Options","DENY");
  r.headers.set("Strict-Transport-Security","max-age=31536000");
  r.headers.set("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  return r;
};
