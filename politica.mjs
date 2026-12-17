import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";

export async function politica(){
  const html=(await readFile("public/index.html","utf8")).replaceAll("\r\n","\n");
  const js=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
  const modelos=JSON.parse(html.match(/const modelos=(.*);/)[1]);
  for(const modelo of Object.values(modelos))js.push(modelo.script);
  const hashes=js.map(s=>"'sha256-"+createHash("sha256").update(s).digest("base64")+"'");
  const actual=await readFile("netlify.toml","utf8");
  if(!actual.includes("script-src 'self'"))throw Error("Falta script-src");
  return actual.replace(/script-src 'self'[^;]*/,"script-src 'self' "+[...new Set(hashes)].sort().join(" "));
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  await writeFile("netlify.toml",await politica());
