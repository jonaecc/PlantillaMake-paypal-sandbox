import {getStore} from "@netlify/blobs";
import {timingSafeEqual,createHash} from "node:crypto";
import {administrar} from "../../panel.mjs";

export const config={path:"/api/panel",rateLimit:{windowLimit:60,windowSize:60,aggregateBy:["ip","domain"]}};
const hash=s=>createHash("sha256").update(s).digest();
export default async function panel(req){
  const env=globalThis.Netlify?.env;
  const clave=env?.get("ADMIN_TOKEN");
  const responder=(datos,status=200)=>Response.json(datos,{status,headers:{"Cache-Control":"private, no-store"}});
  if(req.method!=="POST")return responder({},405);
  if(!clave || clave.trim().length<16)return responder({error:"Configurá ADMIN_TOKEN en Netlify con al menos 16 caracteres y volvé a desplegar."},503);
  if(!timingSafeEqual(hash(req.headers.get("Authorization")||""),hash("Bearer "+clave)))return responder({error:"Revisá la clave del panel."},401);
  try{
    const store=getStore({name:"compras",consistency:"strong"});
    return responder(await administrar(store,env,await req.json()));
  }catch{
    return responder({error:"No se pudo completar la operación. Actualizá el panel para comprobar el resultado."},500);
  }
}
