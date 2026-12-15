import {randomUUID,randomBytes,createHash,timingSafeEqual} from "node:crypto";
import QRCode from "qrcode";
import {newSecret,otpauthUrl,verifyCode} from "./totp.mjs";
import {checkPassword,hasSession,clearCookie,makeCookie,reserveAttempt,clearFails,GLOBAL_2FA} from "./auth.mjs";
const digest=s=>createHash("sha256").update(String(s)).digest();
const opciones=rec=>rec?{onlyIfMatch:rec.etag}:{onlyIfNew:true};

export async function acceso(req,store,clave,d,ip,now=Date.now()){
  const error=(mensaje,status=400)=>({status,datos:{error:mensaje}});
  const bloqueado=error("Demasiados intentos. Probá de nuevo más tarde.",429);
  const conflicto=error("El acceso cambió. Volvé a ingresar.",401);
  if(d.accion==="salir")return {cookie:clearCookie(),datos:{ok:true}};
  let rec=await store.getWithMetadata("estado",{type:"json"});
  if(!rec){
    await store.setJSON("estado",{epoch:randomUUID()},{onlyIfNew:true});
    rec=await store.getWithMetadata("estado",{type:"json"});
  }
  const activo=rec.data;
  const ingresar=estado=>({cookie:makeCookie(clave,"",now,estado.epoch),doble:!!estado.secret});
  if(d.accion==="ingresar"){
    if((await reserveAttempt(store,ip,now)).locked)return bloqueado;
    if(!checkPassword(clave,d.clave))return error("Revisá la clave del panel.",401);
    await clearFails(store,ip);
    if(!activo.secret)return ingresar(activo);
    if(!d.codigo)return {datos:{segundo:true}};
  }else if(!hasSession(req,clave,"",now,activo.epoch))return conflicto;
  if(d.accion==="preparar"){
    if(activo.secret)return error("Ya está activa la verificación.");
    const secret=newSecret(),respaldo=randomBytes(12).toString("hex");
    const qr=await QRCode.toDataURL(otpauthUrl(secret,"Administración","Mi App Fácil"),{width:224,margin:2});
    await store.setJSON("pendiente",{secret,hash:digest(respaldo).toString("hex"),epoch:activo.epoch,vence:now+600000});
    return {datos:{qr,secret,respaldo}};
  }
  if(d.accion==="activar"){
    const p=await store.getWithMetadata("pendiente",{type:"json"});
    if(activo.secret||!p||p.data.epoch!==activo.epoch||now>=p.data.vence)return error("Empezá la configuración de nuevo.");
    const lastStep=verifyCode(p.data.secret,d.codigo,{now});
    if(lastStep===null)return error("Revisá los seis dígitos de la app.");
    const nuevo={secret:p.data.secret,hash:p.data.hash,epoch:randomUUID(),lastStep};
    if(!(await store.setJSON("estado",nuevo,opciones(rec))).modified)return conflicto;
    await store.delete("pendiente");
    return ingresar(nuevo);
  }
  if(d.accion==="ingresar"||d.accion==="desactivar"){
    if(!activo.secret)return conflicto;
    if((await reserveAttempt(store,GLOBAL_2FA,now)).locked)return bloqueado;
    const paso=verifyCode(activo.secret,d.codigo,{now,lastStep:activo.lastStep});
    const recuperar=timingSafeEqual(digest(String(d.codigo||"").trim().toLowerCase()),Buffer.from(activo.hash,"hex"));
    if(paso===null&&!recuperar)return error("Código incorrecto o ya usado. Esperá el siguiente.");
    const nuevo=recuperar||d.accion==="desactivar"?{epoch:randomUUID()}:{...activo,lastStep:paso};
    if(!(await store.setJSON("estado",nuevo,opciones(rec))).modified)return conflicto;
    await clearFails(store,GLOBAL_2FA);
    return {...ingresar(nuevo),recuperar};
  }
  return {doble:!!activo.secret};
}
