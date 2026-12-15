import { build } from "esbuild";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Tudo fica no HTML para permitir o uso por file://, sem servidor ou rede.
const assets = resolve("apps/frontend/public/assets");
const image = async (name) => {
  const mime = name.endsWith(".png") ? "png" : "jpeg";
  return "data:image/" + mime + ";base64," + (await readFile(resolve(assets, name))).toString("base64");
};
const images = {};
for (const name of ["gabinete.jpg", "papel1.png", "papel2.png", "papel3.png"]) {
  images["/assets/" + name] = await image(name);
}
const { outputFiles } = await build({
  entryPoints: ["demo/main.ts"],
  outfile: "dist/demo.js",
  write: false,
  bundle: true,
  target: "es2022",
  format: "iife",
  tsconfig: "demo/tsconfig.json",
  external: ["/assets/*"],
  minify: true
});
const bundled = (ext) => outputFiles.find(file => file.path.endsWith(ext)).text;
const markup = `<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ImperIA • Gabinete do Governante</title>
<style>${bundled(".css")}</style>
<main class="game-container" aria-label="ImperIA · Demonstração local sem IA">
  <canvas width="1280" height="720" aria-hidden="true"></canvas>
</main>
<script>${bundled(".js")}</script>
</html>`;
const html = markup.replace(/\/assets\/[\w.-]+/g, path => {
  if (!images[path]) throw new Error("Imagem ausente no pacote " + path);
  return images[path];
});
await mkdir("dist", { recursive: true });
await writeFile("dist/ImperIA.html", html);
console.log("Abra dist/ImperIA.html no navegador.");
