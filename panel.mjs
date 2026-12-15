import {configurar,leer} from "./tienda.mjs";
import {productos,vender} from "./vender.mjs";
import {reenviar} from "./entrega.mjs";
const refValida=k=>/^[a-f0-9-]{36}$/.test(k);
const fecha=()=>new Date().toISOString();

export async function administrar(store,base,d,mp=fetch,transporte){
  const ajustes=await leer(store,"ajustes")||{};
  if(d.accion==="producto"){
    if(!Object.hasOwn(productos,d.id)||!Number.isSafeInteger(d.precio)||d.precio<1)
      return {error:"Ingresá el precio en pesos enteros, mayor que cero."};
    if(d.link!==undefined && !/^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/[\w-]+(?:\?[^\s"<>]*)?$/.test(d.link))
      return {error:"Revisá el enlace de la carpeta de Google Drive."};
    ajustes.items??={};
    const item=ajustes.items[d.id]??={};
    item.precio=d.precio;
    if(d.link!==undefined)item.link=d.link;
    if(typeof d.activo==="boolean")item.activo=d.activo;
    await store.setJSON("ajustes",ajustes);
  }
  if(d.accion==="marca"){
    if(!d.marca?.trim()||d.marca.length>50||/[\r\n]/.test(d.marca)||
      (d.soporte&&!/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(d.soporte)))return {error:"Revisá el nombre y el correo de soporte."};
    await store.setJSON("ajustes",{...ajustes,marca:d.marca.trim(),soporte:d.soporte||""});
  }
  const env=await configurar(store,base);
  const modo=env.get("VENTAS");
  if(d.accion==="consultar"){
    if(!refValida(d.ref)||modo!=="prueba")return {error:"Operación de prueba inválida."};
    const r=await vender(new Request("https://panel.local/?accion=estado&compra="+d.ref),store,env,mp,false,undefined,false,true);
    const res=await r.json();
    if(!r.ok)return {error:res.error||"No se pudo consultar Mercado Pago."};
    return {consulta:res};
  }
  if(d.accion==="ensayo"){
    if(modo!=="prueba"||!env.get("MP_WEBHOOK_SECRET")||!env.get("GMAIL_USER")||!env.get("GMAIL_APP_PASSWORD"))
      return {error:"Revisá el modo prueba y las variables de Gmail y del webhook."};
    const req=new Request("https://panel.local/?accion=comprar&app=turnos",{method:"POST",
      body:JSON.stringify({nombre:"Ensayo",email:"prueba@example.com"})});
    const r=await vender(req,store,env,mp,false,undefined,true);
    const res=await r.json();
    return res.link?{enlace:res.link,referencia:res.ref.slice(0,8)}:{error:res.error||"No se pudo crear la prueba."};
  }
  if(d.accion==="reenviar"){
    if(!refValida(d.ref)||modo!=="prueba")return {error:"El reenvío está desactivado."};
    const v=await leer(store,d.ref);
    if(v?.modo!==modo || !await leer(store,"aprobada/"+d.ref))return {error:"No se encontró una compra aprobada."};
    const r=await vender(new Request("https://panel.local/?accion=estado&compra="+d.ref),store,env,mp);
    if((await r.json()).estado!=="prueba")return {error:"Mercado Pago no confirmó la operación."};
    const clave="reenvio/"+d.ref;
    const actual=await store.getWithMetadata(clave,{type:"json"});
    if(actual && Date.now()-Date.parse(actual.data.fecha)<60000)
      return {error:"Esperá un minuto o revisá el último envío en Gmail."};
    const id=fecha().replaceAll(":","-");
    const reserva=await store.setJSON(clave,{fecha:fecha(),estado:"en proceso"},actual?{onlyIfMatch:actual.etag}:{onlyIfNew:true});
    if(!reserva.modified)return {error:"Ya hay un envío iniciado."};
    try{
      const estado=await reenviar(store,env,d.ref,v,productos[v.k],env.get("DRIVE_"+v.k.toUpperCase()),id,transporte);
      await store.setJSON(clave,{estado,fecha:fecha()});
      if(estado!=="enviado")return {error:"Revisá el envío en Gmail."};
    }catch{
      await store.setJSON(clave,{estado:"revisar",fecha:fecha()});
      return {error:"No pudimos comprobar la entrega. Revisá Gmail."};
    }
  }
  const items=Object.entries(productos).map(([id,titulo])=>{
    const k=id.toUpperCase();
    return {id,titulo,precio:Number(env.get("PRECIO_"+k))||0,link:env.get("DRIVE_"+k)||"",activo:env.get("PAUSA_"+k)!=="si"};
  });
  const claves=new Set((await store.list()).blobs.map(b=>b.key));
  const ventas=[];
  const refs=[...claves].filter(refValida);
  const dato=k=>claves.has(k)?leer(store,k):null;
  for(let i=0;i<refs.length;i+=8){
    await Promise.all(refs.slice(i,i+8).map(async ref=>{
      const v=await leer(store,ref);
      if(!v||!Object.hasOwn(productos,v.k))return;
      const [p,w,c,r]=await Promise.all([dato("aprobada/"+ref),dato("webhook/"+ref),dato((v.modo==="prueba"?"prueba-correo/":"correo/")+ref),dato("reenvio/"+ref)]);
      ventas.push({ref,ensayo:!!v.ensayo,k:v.k,fecha:v.fecha,modo:v.modo,monto:v.monto,nombre:v.nombre,email:v.email,
        pago:p?.pago,aprobada:p?.fecha,webhook:w?.fecha,correo:r?.estado||c?.estado,envio:r?.fecha||c?.fecha});
    }));
  }
  return {ventas:ventas.sort((a,b)=>b.fecha.localeCompare(a.fecha)),items,marca:env.get("MARCA"),soporte:env.get("SOPORTE"),modo:["prueba","produccion"].includes(modo)?modo:"pausa"};
}
