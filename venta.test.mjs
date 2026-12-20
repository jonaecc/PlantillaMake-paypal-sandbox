import { test } from "node:test";
import assert from "node:assert/strict";
import { vender, productos } from "./vender.mjs";

import {readFile,readdir} from "node:fs/promises";
import { archivo } from "./entrega.mjs";
import { prepararEntregas } from "./aislamiento.mjs";
globalThis.fetch = () => { throw Error("Red desactivada en pruebas"); };
const produccion = {deploy:{context:"production",published:true}};
const reales = prepararEntregas(process.env);
const claves = reales ? (await readdir("entregas",{recursive:true})).map(k=>"entregas/"+k.replaceAll("\\","/"))
  : Object.keys(productos).map(k=>archivo(k).key);
const contenido = key => reales ? readFile(key) : Buffer.from("simulado: "+key+" Empeza-aca.pdf");
const blobs={
  list:()=>({blobs:claves.map(key=>({key}))}),
  get:async key=>new Response(await contenido(key)).body
};
for (const app of Object.keys(productos)) test("Compra y entrega de " + app, async () => {
  const variables = { MP_WEBHOOK_SECRET:"simulado", SITE_URL:"https://tienda.example", VENTAS:"produccion", MP_ACCESS_TOKEN:"simulado", ["PRECIO_"+app.toUpperCase()]:"500" };
  const env = {get:k=>variables[k]};
  const data = new Map();
  const store = { get:k=>data.get(k), setJSON:(k,v,o)=>{if(o?.onlyIfNew && data.has(k))return {modified:false}; data.set(k,v);return {modified:true}} };
  let preferencia, pago, tags=[], collector_id=123;
  async function mp(url, opciones) {
    if (url.endsWith("/users/me")) return Response.json({id:123,tags});
    if (url.endsWith("/preferences")) {
      preferencia = JSON.parse(opciones.body);
      return Response.json({id:"pref",collector_id,init_point:"https://www.mercadopago.com.ar/checkout",sandbox_init_point:"https://sandbox.mercadopago.com.ar/prueba"});
    }
    return Response.json(url.includes("/search?") ? {results:[pago]} : pago);
  }
  async function api(q, method="GET") {
    const r = await vender(new Request(variables.SITE_URL+"/api/venta?accion="+q,{method,body:method==="POST"?JSON.stringify({nombre:"Ana",email:"ana@example.org",precio:500,modo:variables.VENTAS}):undefined}),store,env,mp,false,{blobs});
    return r.json();
  }
  const catalogo = await api("catalogo");
  assert.equal(catalogo[app],500);
  assert.equal(catalogo._modo,"produccion");
  assert.ok(!JSON.stringify(catalogo).includes("drive"));
  const {ref} = await api("comprar&app="+app,"POST");
  assert.equal(preferencia.external_reference,ref);
  assert.equal(preferencia.items[0].unit_price,500);
  assert.ok(preferencia.back_urls.success.startsWith(variables.SITE_URL));
  assert.equal(preferencia.notification_url,variables.SITE_URL+"/api/mp/webhook");
  const bajar=url=>vender(new Request(variables.SITE_URL+url),store,env,mp,false,{blobs});
  const base = {external_reference:ref,collector_id:123,currency_id:"ARS",transaction_amount:500,status:"approved",live_mode:true};
  for (const caso of [{status:"pending"},{status:"rejected"},{currency_id:"USD"},{transaction_amount:10},{external_reference:"otra"},{collector_id:456},{live_mode:false},{transaction_amount_refunded:5}]) {
    pago={...base,...caso};
    assert.equal((await api("estado&compra="+ref+"&pago=123")).descarga,undefined);
    assert.equal((await bajar("/api/venta?accion=descargar&tipo=zip&compra="+ref)).status,403);
  }
  pago=base;
  const {descarga,guia}=await api("estado&compra="+ref);
  assert.equal(guia,undefined);
  assert.equal((await bajar(descarga.replace("tipo=zip","tipo=pdf"))).status,403);
  const nombre=app[0].toUpperCase()+app.slice(1)+".zip";
  const r=await bajar(descarga+"&app=otra");
  assert.equal(r.status,200);
  assert.equal(r.headers.get("content-type"),"application/zip");
  assert.match(r.headers.get("cache-control"),/no-store/);
  assert.ok(r.headers.get("content-disposition").includes(nombre));
  const paquete=Buffer.from(await r.arrayBuffer());
  assert.deepEqual(paquete,await contenido("entregas/"+app+"/"+nombre));
  assert.ok(paquete.includes("Empeza-aca.pdf"));
  assert.ok(data.get("descarga/"+ref+"/zip").fecha);
  pago={...base,transaction_amount_refunded:1};
  assert.equal((await bajar(descarga)).status,403);
  assert.equal((await bajar(descarga.replace("tipo=zip","tipo=otro"))).status,403);
  const faltan={list:()=>({blobs:[]})};
  const sinArchivo=q=>vender(new Request(variables.SITE_URL+"/?accion="+q,{method:q==="catalogo"?"GET":"POST"}),store,env,mp,false,{blobs:faltan});
  assert.equal((await (await sinArchivo("catalogo")).json())[app],null);
  assert.equal((await sinArchivo("comprar&app="+app)).status,400);
  variables.VENTAS="prueba";
  tags=["test_user"];
  const prueba=await api("comprar&app="+app,"POST");
  assert.equal(data.get(prueba.ref).email,undefined);
  assert.equal(prueba.link,"https://www.mercadopago.com.ar/checkout");
  tags=[];
  assert.equal((await api("comprar&app="+app,"POST")).link,undefined);
  tags=["test_user"];
  collector_id=456;
  assert.equal((await api("comprar&app="+app,"POST")).link,undefined);
  pago={...base,external_reference:prueba.ref,collector_id:123,live_mode:false};
  assert.equal((await api("estado&compra="+prueba.ref)).estado,"prueba");
  assert.equal((await api("estado&compra="+prueba.ref)).descarga,undefined);
  assert.equal((await bajar("/api/venta?accion=descargar&tipo=zip&compra="+prueba.ref)).status,403);
  pago.live_mode=true;
  assert.equal((await api("estado&compra="+prueba.ref)).estado,"prueba");
  pago.collector_id=456;
  assert.equal((await api("estado&compra="+prueba.ref)).estado,"sin_validar");
  delete variables.VENTAS;
  assert.equal((await api("catalogo"))[app],null);
});

import venta from "./netlify/functions/venta.mjs";

test("La vidriera sin configurar muestra las seis demos y rechaza compras", async () => {
  const base = "https://tienda.example/api/venta?accion=";
  const res = await venta(new Request(base + "catalogo"),produccion);
  assert.equal(res.status, 200);
  const catalogo = await res.json();
  assert.equal(Object.keys(catalogo).length, 7);
  assert.equal(catalogo._modo,"pausa");
  for (const app of Object.keys(productos)) {
    assert.equal(catalogo[app], null);
    const pago = await venta(new Request(base + "comprar&app=" + app, { method: "POST" }),produccion);
    assert.equal(pago.status, 503);
  }
});

import { createHmac } from "node:crypto";
import webhook, { firmado } from "./netlify/functions/webhook.mjs";
const destino="https://example.org/api/mp/webhook?type=payment&data.id=123";
test("Webhook firmado y bloqueo con ventas pausadas",async()=>{
  const v1=createHmac("sha256","ejemplo").update("id:123;request-id:abc;ts:1234;").digest("hex");
  const req=new Request(destino,{method:"POST",headers:{"x-signature":"ts=1234,v1="+v1,"x-request-id":"abc"}});
  assert.ok(firmado(req,"ejemplo"));
  assert.ok(!firmado(req,"otro"));
  globalThis.Netlify={env:{get:()=>"pausa"}};
  try {
    assert.equal((await webhook(req,produccion)).status,503);
    assert.equal((await venta(new Request("https://example.org/api/venta?accion=comprar&app=ropa",{method:"POST"}),produccion)).status,503);
  } finally { delete globalThis.Netlify; }
});
for(const modo of ["prueba","produccion"]) test("Retorno y dos avisos simultáneos en "+modo,async()=>{
  const ref="abc12345-aaaa-bbbb-cccc-123456789012";
  const vars={SITE_URL:"https://example.org",VENTAS:modo,PRECIO_ROPA:"38000"};
  const env={get:k=>vars[k]||"simulado"};
  const base={modo,k:"ropa",email:"ana@example.com",nombre:"Ana",monto:38000,vendedor:"789"};
  const datos=new Map([[ref,base]]);
  const store={get:k=>datos.get(k),setJSON(k,v,o){
    if(o?.onlyIfNew && datos.has(k))return {modified:false};
    datos.set(k,v);return {modified:true};
  }};
  const p={id:123,collector_id:789,external_reference:ref,status:"pending",transaction_amount:38000,currency_id:"ARS",live_mode:modo==="produccion"};
  async function simular(url){
    if (url.endsWith("/users/me")) return Response.json({id:789,tags:["test_user"]});
    return Response.json(p);
  }
  const aviso=()=>vender(new Request(destino,{method:"POST"}),store,env,simular,true);
  const retorno=()=>vender(new Request(vars.SITE_URL+"/api/venta?accion=estado&pago=123&compra="+ref),store,env,simular,false,{blobs});
  await aviso();
  assert.equal(datos.size,1);
  p.status="approved";
  const [r,a,b]=await Promise.all([retorno(),aviso(),aviso()]);
  assert.equal(a.status,200);assert.equal(b.status,200);
  assert.ok(datos.has("aprobada/"+ref));
  assert.equal(!!(await r.json()).descarga,modo==="produccion");
  const invalido=await vender(new Request(vars.SITE_URL+"/api/venta?accion=comprar&app=ropa",{method:"POST",body:JSON.stringify({nombre:"Ana",email:"sin-arroba",precio:38000,modo})}),store,env,simular,false,{blobs});
  assert.equal(invalido.status,400);
});

import {administrar} from "./panel.mjs";
import {configurar} from "./tienda.mjs";
import panel from "./netlify/functions/panel.mjs";
test("Panel cerrado por defecto",async()=>{
  const req=new Request("https://tienda.example/api/panel",{method:"POST"});
  assert.equal((await panel(req,produccion)).status,503);
  globalThis.Netlify={env:{get:()=>"clave-simulada-de-prueba"}};
  try{assert.equal((await panel(req,produccion)).status,401)}finally{delete globalThis.Netlify}
});
test("Productos, ajustes, historial y aviso independiente de la consulta",async()=>{
 const ref="abc12345-aaaa-bbbb-cccc-123456789012";
 const vars={SITE_URL:"https://example.org",VENTAS:"prueba",MP_ACCESS_TOKEN:"ejemplo",PRECIO_ROPA:"38000",};
 const env={get:k=>vars[k]};
 const data=new Map([[ref,{modo:"prueba",k:"ropa",vendedor:"123",monto:38000,fecha:new Date().toISOString()}]]);
 const store={get:k=>data.get(k),getWithMetadata:k=>data.has(k)?{data:data.get(k)}:null,
   list:()=>({blobs:[...data.keys()].map(key=>({key}))}),setJSON(k,v,o){
    if(o?.onlyIfNew&&data.has(k))return {modified:false};
    data.set(k,v);return {modified:true};
 }};
 const admin=d=>administrar(store,env,d,fetch,blobs);
 await admin({accion:"producto",id:"ropa",precio:45000,activo:false});
 const resumen=await admin({accion:"marca",marca:"Mi marca",soporte:"ayuda@example.org"});
 assert.equal(resumen.items.find(i=>i.id==="ropa").precio,45000);
 assert.equal(resumen.marca,"Mi marca");
 const nuevo=await configurar(store,env);
 const cat=await vender(new Request("https://example.org/?accion=catalogo"),store,nuevo);
 assert.equal((await cat.json()).ropa,null);
 const p={id:123,collector_id:123,external_reference:ref,currency_id:"ARS",transaction_amount:38000,status:"approved",live_mode:false};
 const mp=async url=>Response.json(url.includes("search?")?{results:[p]}:p);
 await vender(new Request(destino,{method:"POST"}),store,nuevo,mp,true);
 const [registro]=(await admin({})).ventas;
 assert.ok(registro.webhook && registro.aprobada);
 assert.equal(registro.monto,38000);
});

import {acceso} from "./acceso.mjs";
import {stepAt,codeFor} from "./totp.mjs";
import {randomUUID} from "node:crypto";
function memoria(){
  const datos=new Map();
  return {
    list:()=>({blobs:[...datos.keys()].map(key=>({key}))}),
    get:k=>datos.get(k)?.data,
    getWithMetadata:k=>datos.get(k),
    delete:k=>datos.delete(k),
    setJSON(k,data,o={}){
      if((o.onlyIfNew&&datos.has(k))||(o.onlyIfMatch&&datos.get(k)?.etag!==o.onlyIfMatch))return {modified:false};
      datos.set(k,{data,etag:randomUUID()});
      return {modified:true};
    }
  };
}
test("2FA opcional, activación, sesión, código de uso único y recuperación",async()=>{
  const store=memoria(),clave=randomUUID(),now=Date.now();
  const pedir=(d,cookie="",ms=0)=>acceso(new Request("https://example.org/api/panel",{headers:{cookie:cookie.split(";")[0]}}),store,clave,d,"local",now+ms);
  const login={accion:"ingresar",clave};
  const s=await pedir(login);
  assert.equal(s.doble,false);
  const a=await pedir({accion:"preparar"},s.cookie);
  assert.ok(a.datos.qr.startsWith("data:image/png"));
  const codigo=codeFor(a.datos.secret,stepAt(now));
  const activo=await pedir({accion:"activar",codigo},s.cookie);
  assert.equal(activo.doble,true);
  assert.equal((await pedir({},s.cookie)).status,401);
  assert.ok((await pedir(login)).datos.segundo);
  assert.equal((await pedir({...login,codigo})).status,400);
  const siguiente=codeFor(a.datos.secret,stepAt(now)+1);
  const inicio=await pedir({...login,codigo:siguiente},"",30000);
  assert.ok(inicio.doble);
  assert.ok((await pedir({},inicio.cookie,30000)).doble);
  const r=await pedir({...login,codigo:a.datos.respaldo},"",30000);
  assert.ok(r.recuperar);assert.equal(r.doble,false);
  assert.equal((await pedir({},inicio.cookie,30000)).status,401);
  const b=await pedir({accion:"preparar"},r.cookie);
  assert.equal((await pedir({accion:"activar",codigo},r.cookie,610000)).status,400);
  const alta=await pedir({accion:"activar",codigo:codeFor(b.datos.secret,stepAt(now))},r.cookie);
  const baja=await pedir({accion:"desactivar",codigo:codeFor(b.datos.secret,stepAt(now)+1)},alta.cookie,30000);
  assert.equal(baja.doble,false);
});

test("Solo el webhook de la prueba privada registra la aprobación aunque el comprador no vuelva",async()=>{
  const store=memoria();
  const variables={SITE_URL:"https://example.org",VENTAS:"prueba",MP_ACCESS_TOKEN:"ejemplo",PRECIO_TURNOS:"38000",MP_WEBHOOK_SECRET:"simulado",};
  const env={get:k=>variables[k]};
  let ref;
  const simular=async(url,op)=>{
    if(url.endsWith("users/me"))return Response.json({id:42,tags:["test_user"]});
    if(url.endsWith("preferences")){
      const pref=JSON.parse(op.body);ref=pref.external_reference;
      assert.equal(pref.auto_return,undefined);
      assert.equal(pref.notification_url,variables.SITE_URL+"/api/mp/webhook");
      return Response.json({id:"pref",collector_id:42,init_point:"https://www.mercadopago.com.ar/checkout"});
    }
    return Response.json({id:123,external_reference:ref,collector_id:42,status:"approved",transaction_amount:38000,currency_id:"ARS",live_mode:false});
  };
  const d=await administrar(store,env,{accion:"ensayo"},simular);
  assert.ok(d.enlace);
  const estado=async()=> (await vender(new Request("https://example.org/?accion=estado&compra="+ref),store,env,simular,false)).json();
  const avisar=()=>vender(new Request(destino,{method:"POST"}),store,env,simular,true);
  const consulta={accion:"consultar",ref};
  const sinPago=await administrar(store,env,consulta,async()=>Response.json({results:[]}));
  assert.equal(sinPago.consulta.estado,"sin_pago");
  const datos=await administrar(store,env,consulta,async()=>Response.json({results:[{id:123,external_reference:ref,collector_id:42,status:"approved",transaction_amount:38000,currency_id:"ARS",live_mode:false}]}));
  assert.deepEqual(datos.consulta,{estado:"approved",pago:"123"});
  assert.equal(store.get("webhook/"+ref),undefined);
  assert.equal(store.get("aprobada/"+ref),undefined);
  assert.equal((await estado()).estado,"pending");
  await Promise.all([avisar(),avisar()]);
  assert.ok(store.get("aprobada/"+ref));
  assert.equal((await estado()).estado,"prueba");
});

test("Editar solo el precio conserva las preferencias anteriores",async()=>{
 const store=memoria();
 const vars={VENTAS:"prueba",MP_ACCESS_TOKEN:"simulado",SITE_URL:"https://tienda.example",
   PRECIO_ROPA:"38000"};
 const env={get:k=>vars[k]},importes=[];
 const mp=async(url,op)=>{
   if(url.endsWith("/users/me"))return Response.json({id:42,tags:["test_user"]});
   importes.push(JSON.parse(op.body).items[0].unit_price);
   return Response.json({id:"pref",collector_id:42,init_point:"https://www.mercadopago.com.ar/checkout"});
 };
 const comprar=async precio=>vender(new Request(vars.SITE_URL+"/?accion=comprar&app=ropa",{
   method:"POST",body:JSON.stringify({precio,modo:"prueba",nombre:"Ana",email:"ana@example.org"})
 }),store,await configurar(store,env),mp);
 const {ref}=await (await comprar(38000)).json();
 const editar=precio=>administrar(store,env,{accion:"producto",id:"ropa",precio},fetch,blobs);
 assert.ok((await editar(0)).error);
 await editar(45000);
 assert.equal(store.get(ref).monto,38000);
 assert.equal(store.get("ajustes").items.ropa.link,undefined);
 const config=await configurar(store,env);
 const catalogo=await vender(new Request(vars.SITE_URL+"/?accion=catalogo"),store,config);
 assert.equal((await catalogo.json()).ropa,45000);
 assert.equal((await comprar(38000)).status,409);
 assert.equal((await comprar(45000)).status,200);
 assert.deepEqual(importes,[38000,45000]);
});

import {runInNewContext} from "node:vm";
const crearAvisos=runInNewContext((await readFile("public/recordatorios.js","utf8"))+"\nrecordatorios");
test("Recuperación por navegador solo después de verificar el pago",async()=>{
  const datos=new Map();
  const avisos=crearAvisos(()=>({getItem:k=>datos.get(k),setItem:(k,v)=>datos.set(k,v)}));
  const anterior=randomUUID(), nueva=randomUUID();
  datos.set("ultima-compra",anterior);
  assert.ok(avisos.leer().includes(anterior));
  assert.ok(avisos.recordar(nueva,true));
  assert.equal(avisos.ultima(),nueva);
  assert.equal(avisos.recordar("referencia inválida"),false);
  await assert.rejects(avisos.consultar(nueva,async()=>{throw Error("sin conexión")}));
  for(const estado of ["pending","rejected","cancelled","sin_validar"]){
    assert.equal(await avisos.consultar(nueva,async()=>({estado,app:"ropa"})),null);
  }
  const aprobado=async()=>({estado:"approved",descarga:"/zip",app:"ropa"});
  assert.equal(await avisos.consultar(nueva,aprobado),"ropa");
  assert.equal(await avisos.consultar(nueva,aprobado),"ropa");
  assert.ok(avisos.quitar(nueva));
  assert.equal(await avisos.consultar(nueva,aprobado),null);
  assert.equal(avisos.ultima(),nueva);
  assert.equal(await avisos.consultar(anterior,aprobado),"ropa");
  assert.equal(await avisos.consultar(anterior,async()=>({estado:"refunded"})),null);
  assert.equal(avisos.leer().length,0);
  for(let i=0;i<8;i++)avisos.recordar(randomUUID(),true);
  assert.equal(avisos.leer().length,6);
});
test("Sin almacenamiento no se interrumpe el pago",()=>{
  const avisos=crearAvisos(()=>{throw Error("bloqueado")});
  assert.equal(avisos.recordar(randomUUID(),true),false);
  assert.equal(avisos.leer().length,0);
});

test("salir revoca sólo una sesión y rotar el secreto invalida el resto",async()=>{
  const store=memoria(),clave=randomUUID(),now=Date.now(),secret=randomUUID();
  const pedir=(accion,cookie="",key=secret)=>acceso(new Request("https://local/",{headers:{cookie:cookie.split(";")[0]}}),store,clave,{accion,clave},"local",now,key);
  const a=await pedir("ingresar"),b=await pedir("ingresar");
  await pedir("salir",a.cookie);
  assert.equal((await pedir("estado",a.cookie)).status,401);
  assert.equal((await pedir("estado",b.cookie)).doble,false);
  assert.equal((await pedir("estado",b.cookie,randomUUID())).status,401);
});

test("la política de scripts coincide con la portada y las demos",async()=>{
  const {politica}=await import("./politica.mjs");
  assert.equal(await politica(),await readFile("netlify.toml","utf8"),"Revisá los scripts y ejecutá node politica.mjs");
});
