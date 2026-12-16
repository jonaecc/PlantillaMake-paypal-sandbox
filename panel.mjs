import {configurar,leer} from "./tienda.mjs";
import {productos,vender} from "./vender.mjs";
import {getDeployStore} from "@netlify/blobs";
import {disponibles} from "./entrega.mjs";
const refValida=k=>/^[a-f0-9-]{36}$/.test(k);

export async function administrar(store,base,d,mp=fetch,blobs){
  const ajustes=await leer(store,"ajustes")||{};
  if(d.accion==="producto"){
    if(!Object.hasOwn(productos,d.id)||!Number.isSafeInteger(d.precio)||d.precio<1)
      return {error:"Ingresá el precio en pesos enteros, mayor que cero."};
    ajustes.items??={};
    const item=ajustes.items[d.id]??={};
    item.precio=d.precio;
    delete item.link;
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
    const r=await vender(new Request("https://panel.local/?accion=estado&compra="+d.ref),store,env,mp,false,{soloConsulta:true});
    const res=await r.json();
    if(!r.ok)return {error:res.error||"No se pudo consultar Mercado Pago."};
    return {consulta:res};
  }
  if(d.accion==="ensayo"){
    if(modo!=="prueba"||!env.get("MP_WEBHOOK_SECRET"))
      return {error:"Revisá el modo prueba y la firma del webhook."};
    const req=new Request("https://panel.local/?accion=comprar&app=turnos",{method:"POST",
      body:JSON.stringify({nombre:"Ensayo",email:"prueba@example.com"})});
    const r=await vender(req,store,env,mp,false,{ensayo:true});
    const res=await r.json();
    return res.link?{enlace:res.link,referencia:res.ref.slice(0,8)}:{error:res.error||"No se pudo crear la prueba."};
  }
  const listo=await disponibles(blobs??getDeployStore());
  const items=Object.entries(productos).map(([id,titulo])=>{
    const k=id.toUpperCase();
    return {id,titulo,precio:Number(env.get("PRECIO_"+k))||0,listo:listo(id),activo:env.get("PAUSA_"+k)!=="si"};
  });
  const claves=new Set((await store.list()).blobs.map(b=>b.key));
  const ventas=[];
  const refs=[...claves].filter(refValida);
  const dato=k=>claves.has(k)?leer(store,k):null;
  for(let i=0;i<refs.length;i+=8){
    await Promise.all(refs.slice(i,i+8).map(async ref=>{
      const v=await leer(store,ref);
      if(!v||!Object.hasOwn(productos,v.k))return;
      const [p,w,zip,pdf]=await Promise.all([dato("aprobada/"+ref),dato("webhook/"+ref),dato("descarga/"+ref+"/zip"),dato("descarga/"+ref+"/pdf")]);
      ventas.push({ref,ensayo:!!v.ensayo,k:v.k,fecha:v.fecha,modo:v.modo,monto:v.monto,nombre:v.nombre,email:v.email,
        pago:p?.pago,aprobada:p?.fecha,webhook:w?.fecha,zip:zip?.fecha,pdf:pdf?.fecha});
    }));
  }
  return {ventas:ventas.sort((a,b)=>b.fecha.localeCompare(a.fecha)),items,marca:env.get("MARCA"),soporte:env.get("SOPORTE"),modo:["prueba","produccion"].includes(modo)?modo:"pausa"};
}
