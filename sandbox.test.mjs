import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { prepararEntregas } from "./aislamiento.mjs";

// Node 22.15+. Ninguna función puede usar el SDK real durante estas pruebas.
let io=[], reads=[], calls=[], writes=[];
const records = new Map();
globalThis.mockStore = name => {
  io.push(name);
  return {
    list:()=>({blobs:[{key:"entregas/ropa/Ropa.zip"}]}),
    get:key=>records.get(key),
    setJSON(key,v){writes.push(key);records.set(key,v);return {modified:true}}
  };
};
registerHooks({resolve(specifier,context,next){
  if(specifier!=="@netlify/blobs") return next(specifier,context);
  return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(
    "export const getStore=o=>globalThis.mockStore(o.name),getDeployStore=()=>globalThis.mockStore('deploy')"
  )};
}});
const [venta,webhook,panel,paypal] = await Promise.all(
  ["venta","webhook","panel","paypal"].map(async name=>(await import("./netlify/functions/"+name+".mjs")).default)
);
const site="https://preview.example";
const env={
  VENTAS:"produccion", MP_ACCESS_TOKEN:"fake", MP_WEBHOOK_SECRET:"fake", ADMIN_TOKEN:"fake-fake-fake-fake",
  SITE_URL:"https://shop.example", PRECIO_ROPA:"500",
  PAYPAL_SANDBOX:"si",PAYPAL_SANDBOX_ORIGIN:site,PAYPAL_SANDBOX_CURRENCY:"USD",
  PAYPAL_SANDBOX_PRECIO_ROPA:"1.00",PAYPAL_SANDBOX_CLIENT_ID:"fake",PAYPAL_SANDBOX_SECRET:"fake"
};
globalThis.Netlify={env:{get(key){reads.push(key);return env[key]}}};
let respond=()=>{throw Error("Red bloqueada")};
globalThis.fetch=async(url,opts)=>{calls.push(url);return respond(url,opts)};
const ctx=(context,published=false)=>({deploy:{context,published}});
const prod=ctx("production",true), preview=ctx("deploy-preview");
const routes=[
  ...["catalogo","comprar","estado","descargar"].map(a=>[venta,"/api/venta?accion="+a+"&app=ropa",a==="comprar"?"POST":"GET"]),
  [panel,"/api/panel","POST"],[webhook,"/api/mp/webhook?type=payment&data.id=123","POST"]
];
test("Rutas reales cerradas antes de credenciales, datos o red",async()=>{
  for(const [fn,path,method] of routes){
    for(const c of [undefined,{},ctx("other",true),ctx("production"),preview,ctx("dev"),ctx("branch-deploy"),ctx("prueba",true)]){
      assert.equal((await fn(new Request(site+path,{method}),c)).status,503);
    }
    assert.equal((await fn(new Request(site+path+(path.includes("?")?"&":"?")+"pp=return",{method}),prod)).status,503);
  }
  assert.deepEqual(reads,[]);
  for(const [fn,path,method] of routes){
    assert.equal((await fn(new Request(site+path,{method}),prod)).status,503);
    env.VENTAS="prueba";
    assert.equal((await fn(new Request(site+path,{method}),prod)).status,503);
    env.VENTAS="produccion";
  }
  assert.ok(reads.every(k=>["VENTAS","PAYPAL_SANDBOX"].includes(k)));
  assert.deepEqual([io,writes,calls],[[],[],[]]);
});
test("El build solo prepara paquetes en producción",async()=>{
  for(const CONTEXT of [undefined,"unknown","deploy-preview","branch-deploy","dev"]){
    assert.equal(prepararEntregas({CONTEXT,VENTAS:"produccion"}),false);
  }
  assert.equal(prepararEntregas({CONTEXT:"production",VENTAS:"produccion"}),true);
  assert.equal(prepararEntregas({CONTEXT:"production",VENTAS:"prueba"}),false);
  assert.equal(prepararEntregas({...env,CONTEXT:"production"}),false);
});
test("Sandbox aislado, sin configurar, retorno falso, creación y captura simuladas",async()=>{
  reads=[];
  const base=site+"/api/paypal?app=ropa", order="TESTORDER12345678";
  const req=(suffix="",cookie="",price="1.00 USD")=>new Request(base+suffix,{method:"POST",
    headers:{origin:site,cookie,"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({price})});
  for(const c of [undefined,{},ctx("production"),prod,ctx("other"),{deploy:{context:"deploy-preview"}},ctx("deploy-preview",true)])
    assert.equal((await paypal(req(),c)).status,404);
  assert.deepEqual(reads,[]);
  env.PAYPAL_SANDBOX="no";
  assert.equal((await paypal(req(),preview)).status,404);
  env.PAYPAL_SANDBOX="si";
  const back="&pp=return&token="+order;
  const form=await paypal(new Request(base),preview);
  assert.equal(form.status,200);
  assert.equal(form.headers.get("referrer-policy"),"same-origin");
  assert.match(await form.text(),/<form method="post">/);
  const confirm=await paypal(new Request(base+back),preview);
  assert.equal(confirm.status,200);
  assert.match(await confirm.text(),/Confirmar prueba/);
  assert.equal(confirm.headers.get("referrer-policy"),"same-origin");
  for(const path of [site+"/api/paypal",base+"&pp=cancel"]){
    const other=await paypal(new Request(path),preview);
    assert.equal(other.headers.get("referrer-policy"),"no-referrer");
  }
  for(const origin of ["null","https://other.example",null]){
    const invalid=req();
    if(origin===null)invalid.headers.delete("origin");
    else invalid.headers.set("origin",origin);
    const denied=await paypal(invalid,preview);
    assert.equal(denied.status,404);
    assert.equal(denied.headers.get("referrer-policy"),"no-referrer");
    assert.deepEqual(calls,[]);
  }
  assert.equal((await paypal(req(back),preview)).status,404);
  assert.equal((await paypal(req("","","0.01 USD"),preview)).status,404);
  assert.equal((await paypal(new Request(base.replace(site,"https://other.example")),preview)).status,404);
  assert.match(await (await paypal(new Request(site+"/api/paypal"),preview)).text(),/ropa/);
  assert.deepEqual(calls,[]);
  let ref, amount="2.00",redirect="www.paypal.com";
  respond=(url,opts)=>{
    assert.equal(opts.redirect,"error");
    if(url.endsWith("/token"))return Response.json({access_token:"fake"});
    if(url.endsWith("/orders")){
      const body=JSON.parse(opts.body);
      ref=body.purchase_units[0].reference_id;
      assert.deepEqual(body.purchase_units[0].amount,{value:"1.00",currency_code:"USD"});
      assert.equal(body.payment_source.paypal.experience_context.return_url,base+"&pp=return");
      return Response.json({id:order,links:[{rel:"payer-action",href:"https://"+redirect+"/checkoutnow?token="+order}]});
    }
    assert.ok(url.endsWith("/"+order+"/capture"));
    assert.equal(opts.headers["PayPal-Request-Id"],"c-"+ref);
    return Response.json({id:order,status:"COMPLETED",purchase_units:[{reference_id:ref,payments:{
      captures:[{status:"COMPLETED",amount:{value:amount,currency_code:"USD"}}]}}]});
  };
  assert.equal((await paypal(req(),preview)).status,404);
  redirect="www.sandbox.paypal.com";
  const start=await paypal(req(),preview);
  assert.equal(start.status,303);
  assert.equal(start.headers.get("referrer-policy"),"no-referrer");
  const cookie=start.headers.get("set-cookie").split(";")[0],before=calls.length;
  for(const origin of ["null","https://other.example",null]){
    const invalid=req(back,cookie);
    if(origin===null)invalid.headers.delete("origin");
    else invalid.headers.set("origin",origin);
    assert.equal((await paypal(invalid,preview)).status,404);
  }
  assert.equal((await paypal(req(back+"X",cookie),preview)).status,404);
  assert.equal((await paypal(req(back,cookie+"X"),preview)).status,404);
  assert.equal(calls.length,before);
  assert.equal((await paypal(req(back,cookie),preview)).status,404);
  amount="1.00";
  const ok=await paypal(req(back,cookie),preview);
  assert.equal(ok.headers.get("referrer-policy"),"no-referrer");
  assert.equal(ok.headers.has("content-disposition"),false);
  const result=await ok.text();
  assert.match(result,/Prueba confirmada/);
  assert.doesNotMatch(result,/<a\b|accion=descargar/);
  assert.match(ok.headers.get("set-cookie"),/Max-Age=0/);
  assert.ok(reads.every(k=>k.startsWith("PAYPAL_SANDBOX")));
  assert.ok(calls.every(u=>new URL(u).origin==="https://api-m.sandbox.paypal.com"));
  assert.deepEqual([io,writes],[[],[]]);
});
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";

test("Entrega privada de Turnos con captura simulada y permiso temporal",async t=>{
  reads=[]; calls=[]; io=[]; writes=[];
  const merchant="TESTSELLER001",base=site+"/api/paypal?app=turnos";
  env.PAYPAL_SANDBOX_PRECIO_TURNOS="1.00";
  const get=(path,cookie="",context=preview)=>paypal(new Request(path,{headers:{cookie}}),context);
  const post=(path,cookie="")=>paypal(new Request(path,{method:"POST",headers:{origin:site,cookie,
    "content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({price:"1.00 USD"})}),preview);
  assert.equal((await post(base)).status,404);
  env.PAYPAL_SANDBOX_MERCHANT_ID=merchant;
  let order,unit,invalid;
  respond=(url,opts)=>{
    if(url.endsWith("/token"))return Response.json({access_token:"mock"});
    if(url.endsWith("/orders")){
      order=randomUUID().replaceAll("-","").slice(0,17).toUpperCase();
      unit=JSON.parse(opts.body).purchase_units[0];
      return Response.json({id:order,links:[{rel:"payer-action",href:"https://www.sandbox.paypal.com/checkoutnow?token="+order}]});
    }
    assert.ok(url.endsWith("/"+order+"/capture"));
    const cap={id:"TESTCAPTURE",status:"COMPLETED",amount:{...unit.amount}};
    const data={id:order,status:"COMPLETED",purchase_units:[{reference_id:unit.reference_id,
      payee:{merchant_id:merchant},payments:{captures:[cap]}}]};
    invalid?.(data,data.purchase_units[0],cap);
    return Response.json(data);
  };
  const begin=async()=>{
    const start=await post(base);
    assert.equal(start.status,303);
    return {cookie:start.headers.get("set-cookie").split(";")[0],back:base+"&pp=return&token="+order,
      link:base+"&pp=download&ref="+unit.reference_id};
  };
  const canceled=await begin();
  assert.equal((await get(canceled.link,canceled.cookie)).status,404);
  assert.match((await get(base+"&pp=cancel",canceled.cookie)).headers.get("set-cookie"),/Max-Age=0/);
  assert.equal((await get(canceled.link)).status,404);
  for(const change of [d=>d.status="VOIDED",d=>d.id="OTHERORDER",(d,u)=>u.reference_id="otro",
    (d,u)=>u.payee.merchant_id="OTHERSELLER01",(d,u)=>delete u.payee,
    (d,u,c)=>c.status="DECLINED",(d,u,c)=>c.status="PENDING",
    (d,u,c)=>c.amount.value="2.00",(d,u,c)=>c.amount.currency_code="EUR"]){
    invalid=change;
    const {cookie,back,link}=await begin();
    const denied=await post(back,cookie);
    assert.equal(denied.status,404);
    assert.equal(denied.headers.has("set-cookie"),false);
    assert.equal((await get(link,cookie)).status,404);
  }
  invalid=null;
  const {cookie,back,link}=await begin();
  assert.equal((await post(back+"X",cookie)).status,404);
  const result=await post(back,cookie);
  assert.equal(result.status,200);
  const href=(await result.text()).match(/href="([^"]+)"/)[1].replaceAll("&amp;","&");
  assert.equal(new URL(href,base).href,link);
  const grant=result.headers.get("set-cookie").split(";")[0],before=calls.length;
  for(const bad of ["",cookie,grant+"X",canceled.cookie])
    assert.equal((await get(link,bad)).status,404);
  for(const path of [link.replace("turnos","ropa"),canceled.link,link+"&path=other",link+"&app=ropa",
    site+"/sandbox-files/turnos-prueba.zip",site+"/turnos-prueba.zip"])
    assert.equal((await get(path,grant)).status,404);
  for(const context of [prod,{},ctx("unknown"),ctx("branch-deploy",true)])
    assert.equal((await get(link,grant,context)).status,404);
  const zip=await get(link,grant);
  assert.equal(zip.status,200);
  assert.equal(zip.headers.get("content-type"),"application/zip");
  assert.match(zip.headers.get("content-disposition"),/^attachment/);
  assert.match(zip.headers.get("cache-control"),/no-store/);
  const file="sandbox-files/turnos-prueba.zip";
  assert.deepEqual(Buffer.from(await zip.arrayBuffer()),await readFile(file));
  assert.equal(existsSync("public/"+file)||existsSync("public/turnos-prueba.zip"),false);
  assert.match(await readFile("netlify.toml","utf8"),/publish = "public"/);
  const later=Date.now()+301000;
  t.mock.method(Date,"now",()=>later);
  assert.equal((await get(link,grant)).status,404);
  assert.equal(calls.length,before);
  assert.ok(reads.every(k=>k.startsWith("PAYPAL_SANDBOX")));
  assert.ok(calls.every(u=>new URL(u).origin==="https://api-m.sandbox.paypal.com"));
  assert.deepEqual([io,writes],[[],[]]);
  delete env.PAYPAL_SANDBOX_PRECIO_TURNOS;
  delete env.PAYPAL_SANDBOX_MERCHANT_ID;
});
test("Entrada productiva con preferencia de MP y almacenes simulados",async()=>{
  env.PAYPAL_SANDBOX="no";
  calls=[];
  respond=(url,opts)=>{
    if(url.endsWith("/users/me"))return Response.json({id:123,tags:[]});
    assert.ok(url.endsWith("/checkout/preferences"));
    assert.equal(JSON.parse(opts.body).items[0].unit_price,500);
    return Response.json({id:"pref",collector_id:123,init_point:"https://www.mercadopago.com.ar/checkout"});
  };
  const r=await venta(new Request(env.SITE_URL+"/api/venta?accion=comprar&app=ropa",{method:"POST",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({nombre:"Ana",email:"test@example.org",precio:500,modo:"produccion"})}),prod);
  assert.equal(r.status,200);
  assert.equal((await r.json()).link,"https://www.mercadopago.com.ar/checkout");
  assert.equal(calls.length,2);
  assert.equal(writes.length,1);
});