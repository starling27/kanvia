const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const argon2 = require("argon2");
const request = require("supertest");
require("dotenv").config();
require("./test-safety").assertIsolatedTestDatabase();
const { app, prisma } = require("./server");
const { digest } = require("./auth");

const suffix = crypto.randomUUID();
const username = `test-${suffix}`;
let userId;
after(async () => {
  if (userId) {
    await prisma.session.deleteMany({ where: { userId } });
    await prisma.apiToken.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  }
  await prisma.$disconnect();
});

test("login, password rotation, bearer scope and revocation", async () => {
  const user = await prisma.user.create({
    data: {
      username,
      name: "Prueba",
      role: "DOCUMENTATION",
      passwordHash: await argon2.hash("primera-clave-segura"),
      mustChangePassword: true,
    },
  });
  userId = user.id;
  const origin = "http://localhost:3000";
  process.env.APP_ORIGIN = origin;
  const login = await request(app)
    .post("/api/auth/login")
    .set("Origin", origin)
    .send({ username, password: "primera-clave-segura" })
    .expect(200);
  assert.equal(login.body.mustChangePassword, true);
  const cookie = login.headers["set-cookie"][0];
  assert.match(cookie, /HttpOnly/);
  await request(app).get("/api/auth/me").set("Cookie", cookie).expect(200);
  await request(app)
    .post("/api/auth/password")
    .set("Origin", "http://otro.example")
    .set("Cookie", cookie)
    .send({})
    .expect(403);
  await request(app)
    .post("/api/auth/password")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .send({
      currentPassword: "primera-clave-segura",
      newPassword: "segunda-clave-segura",
    })
    .expect(204);
  await request(app).get("/api/auth/me").set("Cookie", cookie).expect(401);
  await prisma.apiToken.create({
    data: { tokenHash: digest("token-prueba"), userId },
  });
  await request(app)
    .get("/api/auth/me")
    .set("Authorization", "Bearer token-prueba")
    .expect(401);
  await request(app)
    .post("/api/admin/service-token")
    .set("Origin", origin)
    .set("Cookie", cookie)
    .expect(401);
  const second = await request(app)
    .post("/api/auth/login")
    .set("Origin", origin)
    .send({ username, password: "segunda-clave-segura" })
    .expect(200);
  await prisma.user.update({ where: { id: userId }, data: { active: false } });
  await request(app)
    .get("/api/auth/me")
    .set("Cookie", second.headers["set-cookie"][0])
    .expect(401);
});
test('login failures return a Spanish JSON response and retry time', async () => {
  let response;
  for (let index=0; index<11; index++) {
    response=await request(app).post('/api/auth/login').set('Origin','http://localhost:3000').send({username:'missing-rate-test',password:'incorrecta'});
  }
  assert.equal(response.status,429);
  assert.match(response.body.error,/intentos fallidos/);
  assert.ok(Number(response.headers['retry-after'])>0);
  assert.ok(response.body.retryAfter>0);
});
