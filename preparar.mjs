import {readFile,mkdir,writeFile} from "node:fs/promises";
import {productos} from "./vender.mjs";
import {archivo} from "./entrega.mjs";

for(const k of Object.keys(productos)){
  for(const tipo of ["zip","pdf"]){
    const {key}=archivo(k,tipo);
    const datos=await readFile(key);
    if(!datos.subarray(0,5).toString().startsWith(tipo==="zip"?"PK":"%PDF-"))
      throw Error("Archivo inválido: "+key);
    await mkdir(".netlify/blobs/deploy/entregas/"+k,{recursive:true});
    await writeFile(".netlify/blobs/deploy/"+key,datos);
  }
}
