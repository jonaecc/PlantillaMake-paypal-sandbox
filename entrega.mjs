export function archivo(k,tipo) {
  const nombre=tipo==="zip" ? k[0].toUpperCase()+k.slice(1)+".zip" : "Empeza-aca.pdf";
  return {nombre,key:"entregas/"+k+"/"+nombre};
}

export async function disponibles(blobs){
  const claves=new Set((await blobs.list({prefix:"entregas/"})).blobs.map(b=>b.key));
  return k=>["zip","pdf"].every(tipo=>claves.has(archivo(k,tipo).key));
}

export function registrar(store,ref,venta,pago){
  return store.setJSON("aprobada/"+ref,{pago:String(pago.id),fecha:new Date().toISOString(),modo:venta.modo},{onlyIfNew:true});
}

export async function descargar(blobs,store,ref,k,tipo){
  const {nombre,key}=archivo(k,tipo);
  const contenido=await blobs.get(key,{type:"stream"});
  if(!contenido)return new Response("Archivo no disponible. Volvé a tu compra e intentá de nuevo.",{status:503,headers:{"Cache-Control":"no-store"}});
  try {
    await store.setJSON("descarga/"+ref+"/"+tipo,{fecha:new Date().toISOString()},{onlyIfNew:true});
  } catch { console.warn("No se pudo registrar la descarga"); }
  return new Response(contenido,{headers:{
    "Content-Type":tipo==="zip"?"application/zip":"application/pdf",
    "Content-Disposition":'attachment; filename="'+nombre+'"',
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff",
    "Referrer-Policy":"no-referrer"
  }});
}
