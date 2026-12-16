export function archivo(k) {
  const nombre=k[0].toUpperCase()+k.slice(1)+".zip";
  return {nombre,key:"entregas/"+k+"/"+nombre};
}

export async function disponibles(blobs){
  const claves=new Set((await blobs.list({prefix:"entregas/"})).blobs.map(b=>b.key));
  return k=>claves.has(archivo(k).key);
}

export function registrar(store,ref,venta,pago){
  return store.setJSON("aprobada/"+ref,{pago:String(pago.id),fecha:new Date().toISOString(),modo:venta.modo},{onlyIfNew:true});
}

export async function descargar(blobs,store,ref,k){
  const {nombre,key}=archivo(k);
  const contenido=await blobs.get(key,{type:"stream"});
  if(!contenido)return new Response("Archivo no disponible. Volvé a tu compra e intentá de nuevo.",{status:503,headers:{"Cache-Control":"no-store"}});
  try {
    await store.setJSON("descarga/"+ref+"/zip",{fecha:new Date().toISOString()},{onlyIfNew:true});
  } catch { console.warn("No se pudo registrar la descarga"); }
  return new Response(contenido,{headers:{
    "Content-Type":"application/zip",
    "Content-Disposition":'attachment; filename="'+nombre+'"',
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff",
    "Referrer-Policy":"no-referrer"
  }});
}
