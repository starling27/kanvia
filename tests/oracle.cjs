const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const https = require("node:https");
const { spawnSync } = require("node:child_process");
const { randomUUID, randomBytes } = require("node:crypto");
const assert = require("node:assert/strict");
require("dotenv").config();
require("../backend/test-safety").assertLocalTestSource();
const root = path.resolve(__dirname, "..");
const project = "kanvia-check-" + randomUUID().slice(0, 8);
const dir = path.join(root, "work", project);
fs.mkdirSync(dir, { recursive: true });
const envFile = path.join(dir, "cloud.env");
const override = path.join(dir, "override.yaml");
function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    env: process.env,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    ...options,
  });
  if (result.status !== 0)
    throw Error("Falló " + command + ": " + (result.stderr || ""));
  return result.stdout;
}
const compose = [
  "compose",
  "--env-file",
  envFile,
  "-f",
  "compose.oracle.yml",
  "-f",
  override,
  "-p",
  project,
];
const targetEnv = () => ({
  ...process.env,
  KANVIA_COMPOSE_FILE: "compose.oracle.yml",
  KANVIA_COMPOSE_ENV: envFile,
  KANVIA_COMPOSE_PROJECT: project,
});
async function freePort() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}
function getTls(port, url) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      {
        hostname: "127.0.0.1",
        port,
        path: url,
        servername: "localhost",
        rejectUnauthorized: false,
        headers: { Host: "localhost", "Accept-Encoding": "gzip" },
      },
      (response) => {
        response.resume();
        response.on("end", () =>
          resolve({
            status: response.statusCode,
            encoding: response.headers["content-encoding"],
          }),
        );
      },
    );
    request.on("error", reject);
    request.setTimeout(10000, () => request.destroy(Error("HTTPS timeout")));
  });
}
async function main() {
  const httpsPort = await freePort(),
    httpPort = await freePort(),
    dbPort = await freePort();
  fs.writeFileSync(
    envFile,
    `POSTGRES_PASSWORD=${randomBytes(32).toString("hex")}\nKANVIA_DOMAIN=localhost\nACME_EMAIL=pilot@example.com\nKANVIA_HTTPS_PORT=${httpsPort}\nKANVIA_HTTP_PORT=${httpPort}\nKANVIA_DB_PORT=${dbPort}\n`,
    { mode: 0o600 },
  );
  // Imagen ya compilada: la prueba no instala certificados públicos ni crea VM.
  fs.writeFileSync(
    override,
    `services:\n  app:\n    image: kanvia-proyecto-app:latest\n    environment:\n      APP_ORIGIN: https://localhost:${httpsPort}\n`,
  );
  const dump = path.join(dir, "pilot.dump"),
    inventory = path.join(dir, "inventory.json");
  try {
    run(process.execPath, ["scripts/backup.cjs", dump]);
    const source = run(process.execPath, ["scripts/db-inventory.cjs"]);
    fs.writeFileSync(inventory, source, { mode: 0o600 });
    const config = JSON.parse(
      run("docker", [...compose, "config", "--format", "json"]),
    );
    assert.equal(config.services.database.ports[0].host_ip, "127.0.0.1");
    assert.equal(config.services.app.ports, undefined);
    run("docker", [...compose, "up", "-d", "--wait", "database"]);
    run(process.execPath, ["scripts/restore.cjs", dump], { env: targetEnv() });
    const check = run(
      process.execPath,
      ["scripts/db-inventory.cjs", "--compare", inventory],
      { env: targetEnv() },
    );
    console.log(check.trim());
    const refused = spawnSync(process.execPath, ["scripts/restore.cjs", dump], {
      cwd: root,
      env: targetEnv(),
      encoding: "utf8",
    });
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /debe estar vacía/);
    run("docker", [...compose, "up", "-d", "--no-build", "--wait"]);
    assert.equal((await getTls(httpsPort, "/")).status, 200);
    const asset = await getTls(httpsPort, "/online.js");
    assert.equal(asset.status, 200);
    assert.equal(asset.encoding, "gzip");
    const health = run("docker", [
      ...compose,
      "exec",
      "-T",
      "app",
      "node",
      "-e",
      `Promise.all(['/live','/ready'].map(async p=>{const r=await fetch('http://127.0.0.1:3000'+p);if(!r.ok)throw Error(p)})).then(()=>console.log('Salud y readiness OK')).catch(()=>process.exit(1))`,
    ]);
    console.log(health.trim());
    const load = `const {PrismaClient}=require('@prisma/client');const c=require('crypto');const p=new PrismaClient();(async()=>{const ids=[],latencies=[];let bytes=0;try{const tokens=[];for(let i=0;i<10;i++){const token=c.randomBytes(32).toString('base64url');const s=await p.session.create({data:{tokenHash:c.createHash('sha256').update(token).digest('hex'),userId:'initial-admin',expiresAt:new Date(Date.now()+60000)}});ids.push(s.id);tokens.push(token);}await Promise.all(tokens.map(async token=>{for(let i=0;i<3;i++){const start=performance.now();const r=await fetch('http://127.0.0.1:3000/api/snapshot',{headers:{Cookie:'kanvia_session='+token}});if(!r.ok)throw Error('snapshot');bytes+=(await r.arrayBuffer()).byteLength;latencies.push(performance.now()-start);}}));latencies.sort((a,b)=>a-b);console.log(JSON.stringify({users:10,requests:latencies.length,p95ms:Math.round(latencies[Math.ceil(latencies.length*.95)-1]),bytes}));}finally{await p.session.deleteMany({where:{id:{in:ids}}});await p.$disconnect();}})().catch(()=>process.exit(1));`;
    console.log(
      "Carga local:",
      run("docker", [
        ...compose,
        "exec",
        "-T",
        "app",
        "node",
        "-e",
        load,
      ]).trim(),
    );
    const names = run("docker", [...compose, "ps", "--format", "json"])
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line).Name);
    console.log(
      run("docker", [
        "stats",
        "--no-stream",
        "--format",
        "{{.Name}}: {{.MemUsage}}",
        ...names,
      ]).trim(),
    );
    console.log(
      "Despliegue Docker aislado, restauración íntegra, rechazo de sobrescritura, HTTPS local, gzip y diez usuarios: OK",
    );
  } finally {
    if (project.startsWith("kanvia-check-"))
      run("docker", [...compose, "down", "--volumes", "--remove-orphans"]);
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
