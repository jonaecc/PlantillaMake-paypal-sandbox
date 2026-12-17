export const leer=(store,key)=>store.get(key,{type:"json"});
export async function configurar(store,env){
  const ajustes=await leer(store,"ajustes") || {};
  const valores={MARCA:/^(mi app fácil|plantillamake)$/i.test(ajustes.marca?.trim()||"") ? "TuAppLista" : ajustes.marca||"TuAppLista",SOPORTE:ajustes.soporte||""};
  for(const [id,p] of Object.entries(ajustes.items||{})){
    const k=id.toUpperCase();
    valores["PRECIO_"+k]=String(p.precio);
    if(typeof p.activo==="boolean")valores["PAUSA_"+k]=p.activo?"no":"si";
  }
  return {get:k=>valores[k]??env.get(k)};
}
