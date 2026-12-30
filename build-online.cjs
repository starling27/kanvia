const fs = require("fs"),
  path = require("path"),
  esbuild = require("esbuild");
fs.mkdirSync("dist", { recursive: true });
esbuild.buildSync({
  entryPoints: ["frontend/online.jsx"],
  bundle: true,
  outfile: "dist/online.js",
  minify: true,
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  banner: { js: "globalThis.__KANVIA_ONLINE__ = true;" },
});
esbuild.buildSync({
  entryPoints: ["model.js"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist/model-server.cjs",
});
const font = fs
  .readFileSync(
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  )
  .toString("base64");
const css = fs
  .readFileSync("style.css", "utf8")
  .replace("FONT_URL", "data:font/woff2;base64," + font);
fs.writeFileSync(
  "dist/online.css",
  fs.readFileSync("dist/tailwind.css", "utf8") +
    "\n" +
    css +
    "\n" +
    fs.readFileSync("frontend/online.css", "utf8"),
);
fs.writeFileSync(
  "dist/index.html",
  '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kanvia</title><link rel="stylesheet" href="/online.css"></head><body><div id="root"></div><script src="/online.js" defer></script></body></html>',
);
