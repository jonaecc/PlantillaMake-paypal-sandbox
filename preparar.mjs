import { prepararEntregas } from "./aislamiento.mjs";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {productos} from "./vender.mjs";
import {archivo} from "./entrega.mjs";

if (prepararEntregas(process.env)) for(const k of Object.keys(productos)){
  const {key}=archivo(k);
  const datos=await readFile(key);
  if(datos.readUInt32LE(0)!==0x04034b50 || !datos.includes("Empeza-aca.pdf"))
    throw Error("Revisá el ZIP y su guía: "+key);
  await mkdir(".netlify/blobs/deploy/entregas/"+k,{recursive:true});
  await writeFile(".netlify/blobs/deploy/"+key,datos);
}
