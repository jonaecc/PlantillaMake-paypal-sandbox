import { test } from "node:test";
import assert from "node:assert/strict";
import { vender, productos } from "./vender.mjs";

for (const app of Object.keys(productos)) test("Compra y entrega de " + app, async () => {
  const variables = { GMAIL_USER:"tienda@example.org", GMAIL_APP_PASSWORD:"simulado", MP_WEBHOOK_SECRET:"simulado", SITE_URL:"https://tienda.example", VENTAS:"produccion", MP_ACCESS_TOKEN:"simulado", ["PRECIO_"+app.toUpperCase()]:"500", ["DRIVE_"+app.toUpperCase()]:"https://drive.google.com/ejemplo-"+app };
  const env = {get:k=>variables[k]};
  const data = new Map();
  const store = { get:k=>data.get(k), setJSON:(k,v,o)=>{if(o?.onlyIfNew && data.has(k))return {modified:false}; data.set(k,v);return {modified:true}} };
  let destinatario, preferencia, pago, tags=[], collector_id=123;
  async function mp(url, opciones) {
    if (url.endsWith("/users/me")) return Response.json({id:123,tags});
    if (url.endsWith("/preferences")) {
      preferencia = JSON.parse(opciones.body);
      return Response.json({id:"pref",collector_id,init_point:"https://www.mercadopago.com.ar/checkout",sandbox_init_point:"https://sandbox.mercadopago.com.ar/prueba"});
    }
    return Response.json(url.includes("/search?") ? {results:[pago]} : pago);
  }
  async function api(q, method="GET") {
    const r = await vender(new Request(variables.SITE_URL+"/api/venta?accion="+q,{method,body:method==="POST"?JSON.stringify({nombre:"Ana",email:"ana@example.org",precio:500,modo:variables.VENTAS}):undefined}),store,env,mp,false,()=>({sendMail:async m=>{destinatario=m.to.address;return {messageId:"ejemplo"}}}));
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
  const base = {external_reference:ref,collector_id:123,currency_id:"ARS",transaction_amount:500,status:"approved",live_mode:true};
  for (const caso of [{status:"pending"},{status:"rejected"},{currency_id:"USD"},{transaction_amount:10},{external_reference:"otra"},{collector_id:456},{live_mode:false},{transaction_amount_refunded:5}]) {
    pago={...base,...caso};
    assert.equal((await api("estado&compra="+ref+"&pago=123")).descarga,undefined);
  }
  pago=base;
  assert.equal((await api("estado&compra="+ref)).descarga,variables["DRIVE_"+app.toUpperCase()]);
  assert.equal((await api("estado&compra="+ref+"&pago=123")).descarga,variables["DRIVE_"+app.toUpperCase()]);
  assert.equal(data.get("correo/"+ref).estado,"enviado");
  assert.equal(destinatario,"ana@example.org");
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
  const res = await venta(new Request(base + "catalogo"));
  assert.equal(res.status, 200);
  const catalogo = await res.json();
  assert.equal(Object.keys(catalogo).length, 7);
  assert.equal(catalogo._modo,"pausa");
  for (const app of Object.keys(productos)) {
    assert.equal(catalogo[app], null);
    const pago = await venta(new Request(base + "comprar&app=" + app, { method: "POST" }));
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
    assert.equal((await webhook(req)).status,503);
    assert.equal((await venta(new Request("https://example.org/api/venta?accion=comprar&app=ropa",{method:"POST"}))).status,503);
  } finally { delete globalThis.Netlify; }
});
for(const modo of ["prueba","produccion"]) test("Retorno y dos avisos simultáneos en "+modo,async()=>{
  const ref="abc12345-aaaa-bbbb-cccc-123456789012";
  const vars={SITE_URL:"https://example.org",VENTAS:modo,DRIVE_ROPA:"https://drive.google.com/ejemplo",PRECIO_ROPA:"38000"};
  const env={get:k=>vars[k]||"simulado"};
  const base={modo,k:"ropa",email:"ana@example.com",nombre:"Ana",monto:38000,vendedor:"789"};
  const datos=new Map([[ref,base]]);
  const store={get:k=>datos.get(k),setJSON(k,v,o){
    if(o?.onlyIfNew && datos.has(k))return {modified:false};
    datos.set(k,v);return {modified:true};
  }};
  const p={id:123,collector_id:789,external_reference:ref,status:"pending",transaction_amount:38000,currency_id:"ARS",live_mode:modo==="produccion"};
  const correos=[];
  const correo=()=>({sendMail:async mensaje=>{
    correos.push(mensaje);
    return {messageId:"mensaje"};
  }});
  async function simular(url){
    if (url.endsWith("/users/me")) return Response.json({id:789,tags:["test_user"]});
    return Response.json(p);
  }
  const aviso=()=>vender(new Request(destino,{method:"POST"}),store,env,simular,true,correo);
  const retorno=()=>vender(new Request(vars.SITE_URL+"/api/venta?accion=estado&pago=123&compra="+ref),store,env,simular,false,correo);
  await aviso();
  assert.equal(datos.size,1);
  p.status="approved";
  const [r,a,b]=await Promise.all([retorno(),aviso(),aviso()]);
  assert.equal(a.status,200);assert.equal(b.status,200);
  assert.ok(datos.has("aprobada/"+ref));
  assert.equal((await r.json()).descarga,modo==="prueba"?undefined:vars.DRIVE_ROPA);
  assert.equal(correos.length,modo==="prueba"?0:1);
  if(correos.length){
    assert.equal(correos[0].to.address,"ana@example.com");
    assert.ok(correos[0].text.includes(vars.DRIVE_ROPA));
    assert.equal(datos.get("correo/"+ref).estado,"enviado");
  }
  const invalido=await vender(new Request(vars.SITE_URL+"/api/venta?accion=comprar&app=ropa",{method:"POST",body:JSON.stringify({nombre:"Ana",email:"sin-arroba",precio:38000,modo})}),store,env,simular,false,correo);
  assert.equal(invalido.status,400);
});

import { entregar } from "./entrega.mjs";
import { createServer } from "node:net";
import nodemailer from "nodemailer";

const gmail={get:k=>({GMAIL_USER:"tienda@example.org",GMAIL_APP_PASSWORD:"prue ba"})[k]};
const pedido=["ref",{modo:"produccion",nombre:"Ana",email:"ana@example.org",monto:38000,k:"ropa"},{id:1},"Ropa","https://drive.google.com/ejemplo"];
test("SMTP local acepta un mensaje de entrega sin contactar a Google",async t=>{
  let recibido="";
  const servidor=createServer(socket=>{
    socket.write("220 localhost SMTP\r\n");
    let resto="",datos=false;
    socket.on("data",chunk=>{
      resto+=chunk;
      const lineas=resto.split("\r\n");
      resto=lineas.pop();
      for(const linea of lineas){
        if(datos && linea!=="."){recibido+=linea+"\n";continue;}
        if(linea==="DATA"){datos=true;socket.write("354 continuar\r\n");continue;}
        if(linea===".")datos=false;
        socket.write("250 OK\r\n");
      }
    });
  });
  await new Promise(resolve=>servidor.listen(0,"127.0.0.1",resolve));
  t.after(()=>servidor.close());
  const store={get:()=>null,setJSON:()=>({modified:true})};
  await entregar(store,gmail,...pedido,config=>{
    assert.equal(config.host,"smtp.gmail.com");
    assert.equal(config.port,465);
    assert.equal(config.secure,true);
    assert.equal(config.auth.pass,"prueba");
    return nodemailer.createTransport({host:"127.0.0.1",port:servidor.address().port,secure:false});
  });
  assert.match(recibido,/ana@example.org/);
  assert.match(recibido,/tienda@example.org/);
  assert.match(recibido,/Ropa\.zip/);
});

test("Un rechazo permite reintentar y una respuesta incierta evita duplicados",async()=>{
  const datos=new Map();
  const store={get:k=>datos.get(k),delete:k=>datos.delete(k),setJSON(k,v,o){
    if(o?.onlyIfNew && datos.has(k))return {modified:false};
    datos.set(k,v);return {modified:true};
  }};
  let intentos=0;
  const probar=code=>entregar(store,gmail,...pedido,()=>({sendMail:async()=>{intentos++;throw {code}}}));
  await assert.rejects(probar("EAUTH"),/pendiente/);
  assert.equal(datos.has("correo/ref"),false);
  await assert.rejects(probar("ETIMEDOUT"),/pendiente/);
  assert.equal(datos.get("correo/ref").estado,"revisar");
  await probar("ETIMEDOUT");
  assert.equal(intentos,2);
});

import { reenviar } from "./entrega.mjs";
test("La prueba autorizada solo llega al remitente una vez",async()=>{
  const datos=new Map(),mensajes=[];
  const store={get:k=>datos.get(k),setJSON(k,v,o){
    if(o?.onlyIfNew && datos.has(k))return {modified:false};
    datos.set(k,v);return {modified:true};
  }};
  const envio=()=>reenviar(store,{get:k=>k==="VENTAS"?"prueba":gmail.get(k)},"operacion",
    {modo:"prueba",k:"turnos",monto:38000,email:"otro@example.com"},"Turnos","https://drive.google.com/ejemplo","envio1",
    ()=>({sendMail:async m=>{mensajes.push(m);return {messageId:"correo"}}}));
  await Promise.all([envio(),envio()]);
  assert.equal(await envio(),"enviado");
  assert.equal(mensajes.length,1);
  assert.equal(mensajes[0].to.address,gmail.get("GMAIL_USER"));
  assert.match(mensajes[0].subject,/PRUEBA/);
  assert.match(mensajes[0].text,/Turnos.zip/);
  assert.ok(!mensajes[0].text.includes("Recibimos tu pago"));
});

import {administrar} from "./panel.mjs";
import {configurar} from "./tienda.mjs";
import panel from "./netlify/functions/panel.mjs";
test("Panel cerrado por defecto",async()=>{
  const req=new Request("https://tienda.example/api/panel",{method:"POST"});
  assert.equal((await panel(req)).status,503);
  globalThis.Netlify={env:{get:()=>"clave-simulada-de-prueba"}};
  try{assert.equal((await panel(req)).status,401)}finally{delete globalThis.Netlify}
});
test("Productos, ajustes, historial y aviso independiente de la consulta",async()=>{
 const ref="abc12345-aaaa-bbbb-cccc-123456789012";
 const vars={SITE_URL:"https://example.org",VENTAS:"prueba",MP_ACCESS_TOKEN:"ejemplo",DRIVE_ROPA:"https://drive.google.com/ejemplo",PRECIO_ROPA:"38000",GMAIL_USER:"tienda@example.org",GMAIL_APP_PASSWORD:"ejemplo"};
 const env={get:k=>vars[k]};
 const data=new Map([[ref,{modo:"prueba",k:"ropa",vendedor:"123",monto:38000,fecha:new Date().toISOString()}]]);
 const store={get:k=>data.get(k),getWithMetadata:k=>data.has(k)?{data:data.get(k)}:null,
   list:()=>({blobs:[...data.keys()].map(key=>({key}))}),setJSON(k,v,o){
    if(o?.onlyIfNew&&data.has(k))return {modified:false};
    data.set(k,v);return {modified:true};
 }};
 const admin=d=>administrar(store,env,d);
 assert.ok((await admin({accion:"producto",id:"ropa",precio:10,link:"https://example.org"})).error);
 const link="https://drive.google.com/drive/folders/demo";
 await admin({accion:"producto",id:"ropa",precio:45000,link,activo:false});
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
 const correos=[];
 const reintentar=()=>administrar(store,env,{accion:"reenviar",ref},mp,()=>({sendMail:async m=>{correos.push(m);return {messageId:"1"}}}));
 assert.equal((await reintentar()).ventas[0].correo,"enviado");
 assert.ok((await reintentar()).error);
 assert.equal(correos.length,1);
 assert.equal(correos[0].to.address,vars.GMAIL_USER);
 assert.ok(correos[0].html.includes(link));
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

test("Solo el webhook de la prueba privada envía la muestra aunque el comprador no vuelva",async()=>{
  const store=memoria(),mensajes=[];
  const variables={SITE_URL:"https://example.org",VENTAS:"prueba",MP_ACCESS_TOKEN:"ejemplo",DRIVE_TURNOS:"https://drive.google.com/drive/folders/demo",PRECIO_TURNOS:"38000",MP_WEBHOOK_SECRET:"simulado",GMAIL_USER:"tienda@example.org",GMAIL_APP_PASSWORD:"prueba"};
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
  const smtp=()=>({sendMail:async m=>{mensajes.push(m);return {messageId:"prueba"}}});
  const d=await administrar(store,env,{accion:"ensayo"},simular,smtp);
  assert.ok(d.enlace);
  const estado=async()=> (await vender(new Request("https://example.org/?accion=estado&compra="+ref),store,env,simular,false,smtp)).json();
  assert.equal((await estado()).estado,"pending");
  assert.equal(mensajes.length,0);
  const avisar=()=>vender(new Request(destino,{method:"POST"}),store,env,simular,true,smtp);
  const consulta={accion:"consultar",ref};
  const sinPago=await administrar(store,env,consulta,async()=>Response.json({results:[]}),smtp);
  assert.equal(sinPago.consulta.estado,"sin_pago");
  const datos=await administrar(store,env,consulta,async()=>Response.json({results:[{id:123,external_reference:ref,collector_id:42,status:"approved",transaction_amount:38000,currency_id:"ARS",live_mode:false}]}),smtp);
  assert.deepEqual(datos.consulta,{estado:"approved",pago:"123"});
  assert.equal(store.get("webhook/"+ref),undefined);
  assert.equal(store.get("aprobada/"+ref),undefined);
  assert.equal(mensajes.length,0);
  await Promise.all([avisar(),avisar()]);
  assert.equal(mensajes.length,1);
  assert.equal(mensajes[0].to.address,variables.GMAIL_USER);
  assert.equal(mensajes[0].attachments[0].cid,"marca@miappfacil");
  assert.equal(store.get("prueba-correo/"+ref).estado,"enviado");
  assert.equal((await estado()).estado,"prueba");
});

test("Editar solo el precio conserva Drive y las preferencias anteriores",async()=>{
 const store=memoria();
 const vars={VENTAS:"prueba",MP_ACCESS_TOKEN:"simulado",SITE_URL:"https://tienda.example",
   PRECIO_ROPA:"38000",DRIVE_ROPA:"https://drive.google.com/drive/folders/original"};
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
 const editar=precio=>administrar(store,env,{accion:"producto",id:"ropa",precio});
 assert.ok((await editar(0)).error);
 await editar(45000);
 assert.equal(store.get(ref).monto,38000);
 assert.equal(store.get("ajustes").items.ropa.link,undefined);
 const config=await configurar(store,env);
 assert.equal(config.get("DRIVE_ROPA"),vars.DRIVE_ROPA);
 const catalogo=await vender(new Request(vars.SITE_URL+"/?accion=catalogo"),store,config);
 assert.equal((await catalogo.json()).ropa,45000);
 assert.equal((await comprar(38000)).status,409);
 assert.equal((await comprar(45000)).status,200);
 assert.deepEqual(importes,[38000,45000]);
 const link="https://drive.google.com/drive/folders/personalizada";
 await administrar(store,env,{accion:"producto",id:"ropa",precio:45000,activo:false,link});
 await editar(46000);
 assert.deepEqual(store.get("ajustes").items.ropa,{precio:46000,activo:false,link});
});

test("Producción entrega por webhook al correo del formulario sin retorno",async()=>{
  const store=memoria(),mensajes=[];
  const vars={SITE_URL:"https://tienda.example",VENTAS:"produccion",MP_ACCESS_TOKEN:"productivo",
    MP_WEBHOOK_SECRET:"firma",GMAIL_USER:"tienda@example.org",GMAIL_APP_PASSWORD:"clave",
    DRIVE_PEDIDOS:"https://drive.google.com/drive/folders/pedidos",PRECIO_PEDIDOS:"38000"};
  const env={get:k=>vars[k]};
  let ref;
  const mp=async(url,op)=>{
    if(url.endsWith("/users/me"))return Response.json({id:77,tags:[]});
    if(url.endsWith("/checkout/preferences")){
      const p=JSON.parse(op.body);ref=p.external_reference;
      return Response.json({id:"preferencia",collector_id:77,init_point:"https://www.mercadopago.com.ar/checkout"});
    }
    return Response.json({id:999,external_reference:ref,collector_id:77,status:"approved",
      transaction_amount:38000,currency_id:"ARS",live_mode:true});
  };
  const smtp=()=>({sendMail:async m=>{mensajes.push(m);return {messageId:"entregado"}}});
  const compra=await vender(new Request(vars.SITE_URL+"/?accion=comprar&app=pedidos",{
    method:"POST",body:JSON.stringify({nombre:"Ana",email:"ana@example.org",precio:38000,modo:"produccion"})
  }),store,env,mp);
  assert.equal(compra.status,200);
  assert.equal(store.get(ref).email,"ana@example.org");
  await Promise.all(Array.from({length:2},()=>vender(new Request(destino,{method:"POST"}),store,env,mp,true,smtp)));
  assert.equal(store.get("webhook/"+ref).pago,"999");
  assert.equal(store.get("correo/"+ref).estado,"enviado");
  assert.equal(mensajes.length,1);
  assert.equal(mensajes[0].to.address,"ana@example.org");
  assert.ok(mensajes[0].html.includes(vars.DRIVE_PEDIDOS));
  delete vars.MP_WEBHOOK_SECRET;
  const cerrado=await vender(new Request(vars.SITE_URL+"/?accion=catalogo"),store,env,mp);
  assert.equal((await cerrado.json()).pedidos,null);
});
