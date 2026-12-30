const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");
const out = path.resolve(process.argv[2] || "dist");
fs.mkdirSync(out, { recursive: true });
const js = esbuild.buildSync({
  entryPoints: ["app.jsx"],
  bundle: true,
  write: false,
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "inline",
  target: "es2020",
}).outputFiles[0].text;
const font = fs
  .readFileSync(
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  )
  .toString("base64");
const css = fs
  .readFileSync("style.css", "utf8")
  .replace("FONT_URL", "data:font/woff2;base64," + font);
const notices = [
  "react",
  "react-dom",
  "scheduler",
  "lucide-react",
  "@fontsource-variable/inter",
]
  .map(
    (n) => n + "\n" + fs.readFileSync("node_modules/" + n + "/LICENSE", "utf8"),
  )
  .join("\n\n")
  .replaceAll("--", "—");
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#ffffff"><title>Kanvia · Tableros</title><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'%3E%3Crect width='36' height='36' rx='10' fill='%23604be3'/%3E%3Cpath stroke='white' stroke-linecap='round' stroke-width='4' d='M10 10v12m8-12v16m8-16v7'/%3E%3C/svg%3E"><style>${css}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script><!--\n${notices}\n--></body></html>`;
fs.writeFileSync(path.join(out, "Kanvia.html"), html);
