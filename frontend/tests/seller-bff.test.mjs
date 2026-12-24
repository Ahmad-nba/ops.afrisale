import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { readFile } from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import ts from "typescript";

const sessionCredential = "S".repeat(43);
const expiredCredential = "E".repeat(43);
const consumedCredential = "R".repeat(43);
const accessCredential = "A".repeat(43);
const cookieName = "__Host-afrisale_seller_session";
const bffSecret = "test-only-shared-bff-secret-value-32";
const calls = [];

let app;
let appOrigin;
let backendOrigin;
let nextProcess;
let backendServer;

async function importTypeScriptModule(filePath) {
  const source = await readFile(filePath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const encoded = Buffer.from(outputText).toString("base64");
  return import(`data:text/javascript;base64,${encoded}`);
}

function readIncomingBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(value));
}

function listen(server, host = "127.0.0.1") {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

async function unusedPort() {
  const server = createNetServer();
  const port = await listen(server);
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function waitForNext() {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (nextProcess.exitCode !== null) {
      throw new Error(`Next.js exited early: ${nextProcessOutput}`);
    }
    try {
      const response = await fetch(`${appOrigin}/api/seller/session`);
      if (response.status === 401) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for Next.js: ${nextProcessOutput}`);
}

let nextProcessOutput = "";

before(async () => {
  backendServer = createServer(async (request, response) => {
    const body = await readIncomingBody(request);
    calls.push({
      method: request.method,
      url: request.url,
      headers: request.headers,
      body,
    });

    if (request.url === "/api/seller/access/exchange") {
      if (request.headers["x-seller-bff-secret"] !== bffSecret) {
        return sendJson(response, 401, { detail: "Invalid BFF secret." });
      }
      const payload = JSON.parse(body.toString("utf8"));
      if (
        payload.credential === expiredCredential ||
        payload.credential === consumedCredential
      ) {
        return sendJson(response, 401, {
          detail: "Invalid or expired seller access credential.",
        });
      }
      return sendJson(response, 200, {
        seller_id: 1,
        session_credential: sessionCredential,
        expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      });
    }

    if (request.url === "/api/seller/me") {
      if (
        request.headers.authorization !== `Bearer ${sessionCredential}` &&
        request.headers.authorization !== `Bearer ${expiredCredential}`
      ) {
        return sendJson(response, 401, { detail: "Invalid seller session." });
      }
      if (request.headers.authorization === `Bearer ${expiredCredential}`) {
        return sendJson(response, 401, { detail: "Seller session expired." });
      }
      return sendJson(response, 200, {
        seller_id: 1,
        display_name: "Pilot Seller",
        session_expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      });
    }

    if (request.url === "/api/seller/logout") {
      return response.writeHead(204).end();
    }
    if (request.url === "/api/seller/catalogue") {
      return sendJson(response, 200, [{ id: 8, name: "Shirt" }]);
    }
    if (request.url === "/api/seller/products") {
      return sendJson(response, 201, { id: 9, name: "New Shirt" });
    }
    if (request.url === "/api/seller/orders") {
      return sendJson(response, 200, [{ id: 23, status: "pending" }]);
    }
    if (request.url === "/api/seller/orders/23") {
      return sendJson(response, 409, { detail: "Already completed." });
    }
    return sendJson(response, 404, { detail: "Not found." });
  });

  const backendPort = await listen(backendServer);
  backendOrigin = `http://127.0.0.1:${backendPort}`;
  const appPort = await unusedPort();
  appOrigin = `http://127.0.0.1:${appPort}`;

  nextProcess = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(appPort), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        SELLER_APP_ORIGIN: appOrigin,
        SELLER_API_BASE_URL: backendOrigin,
        SELLER_BFF_SECRET: bffSecret,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  nextProcess.stdout.setEncoding("utf8");
  nextProcess.stderr.setEncoding("utf8");
  nextProcess.stdout.on("data", (chunk) => (nextProcessOutput += chunk));
  nextProcess.stderr.on("data", (chunk) => (nextProcessOutput += chunk));
  await waitForNext();
});

after(async () => {
  if (nextProcess && nextProcess.exitCode === null) {
    nextProcess.kill();
  }
  if (backendServer?.listening) {
    await new Promise((resolve, reject) =>
      backendServer.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

function csrfHeaders(cookie) {
  return {
    Origin: appOrigin,
    "X-Afrisale-Request": "seller-bff",
    ...(cookie ? { Cookie: cookie } : {}),
  };
}

async function exchange(credential = accessCredential) {
  return fetch(`${appOrigin}/api/seller/access/exchange`, {
    method: "POST",
    headers: {
      ...csrfHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ credential }),
  });
}

describe("seller BFF", () => {
  it("extracts a valid fragment and removes it, including when missing", async () => {
    const { captureAccessCredential } = await importTypeScriptModule(
      "lib/seller/access-link.ts",
    );
    let cleaned = 0;
    assert.equal(
      captureAccessCredential(`#${accessCredential}`, () => (cleaned += 1)),
      accessCredential,
    );
    assert.equal(captureAccessCredential("", () => (cleaned += 1)), null);
    assert.equal(captureAccessCredential("#invalid", () => (cleaned += 1)), null);
    assert.equal(cleaned, 3);
  });

  it("exchanges access links and sets the required Secure HttpOnly host cookie", async () => {
    const response = await exchange();
    const cookie = response.headers.get("set-cookie");
    assert.equal(response.status, 200);
    assert.match(cookie, new RegExp(`^${cookieName}=${sessionCredential};`));
    assert.match(cookie, /Path=\//);
    assert.match(cookie, /Max-Age=3600/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Secure/);
    assert.doesNotMatch(cookie, /Domain=/i);
    assert.equal((await response.text()).includes(sessionCredential), false);

    const exchangeCall = calls.at(-1);
    assert.equal(exchangeCall.url, "/api/seller/access/exchange");
    assert.equal(exchangeCall.headers["x-seller-bff-secret"], bffSecret);
    assert.equal(JSON.parse(exchangeCall.body.toString("utf8")).credential, accessCredential);
  });

  it("does not create sessions for expired or already-consumed links", async () => {
    for (const credential of [expiredCredential, consumedCredential]) {
      const response = await exchange(credential);
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("set-cookie"), null);
    }
  });

  it("rejects cross-origin exchange attempts before contacting FastAPI", async () => {
    const beforeCalls = calls.length;
    const response = await fetch(`${appOrigin}/api/seller/access/exchange`, {
      method: "POST",
      headers: {
        Origin: "https://attacker.example",
        "X-Afrisale-Request": "seller-bff",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ credential: accessCredential }),
    });
    assert.equal(response.status, 403);
    assert.equal(calls.length, beforeCalls);
  });

  it("rejects state-changing requests that omit the custom CSRF header", async () => {
    const beforeCalls = calls.length;
    const response = await fetch(`${appOrigin}/api/seller/logout`, {
      method: "POST",
      headers: { Origin: appOrigin, Cookie: `${cookieName}=${sessionCredential}` },
    });
    assert.equal(response.status, 403);
    assert.equal(calls.length, beforeCalls);
  });

  it("probes the seller session server-side and handles expired sessions", async () => {
    const valid = await fetch(`${appOrigin}/api/seller/session`, {
      headers: { Cookie: `${cookieName}=${sessionCredential}` },
    });
    assert.equal(valid.status, 200);
    assert.equal((await valid.json()).seller_id, 1);
    assert.equal(calls.at(-1).headers.authorization, `Bearer ${sessionCredential}`);

    const expired = await fetch(`${appOrigin}/api/seller/session`, {
      headers: { Cookie: `${cookieName}=${expiredCredential}` },
    });
    assert.equal(expired.status, 401);
    assert.match(expired.headers.get("set-cookie"), /Max-Age=0/);
  });

  it("proxies logout and clears the browser cookie", async () => {
    const response = await fetch(`${appOrigin}/api/seller/logout`, {
      method: "POST",
      headers: csrfHeaders(`${cookieName}=${sessionCredential}`),
    });
    assert.equal(response.status, 204);
    assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
    assert.equal(calls.at(-1).url, "/api/seller/logout");
    assert.equal(calls.at(-1).headers.authorization, `Bearer ${sessionCredential}`);
  });

  it("proxies catalogue and orders requests with the cookie session", async () => {
    const headers = { Cookie: `${cookieName}=${sessionCredential}` };
    const catalogueResponse = await fetch(`${appOrigin}/api/seller/catalogue`, { headers });
    const ordersResponse = await fetch(`${appOrigin}/api/seller/orders`, { headers });
    assert.deepEqual(await catalogueResponse.json(), [{ id: 8, name: "Shirt" }]);
    assert.deepEqual(await ordersResponse.json(), [{ id: 23, status: "pending" }]);
    assert.equal(calls.at(-2).url, "/api/seller/catalogue");
    assert.equal(calls.at(-1).url, "/api/seller/orders");
    assert.equal(calls.at(-1).headers.authorization, `Bearer ${sessionCredential}`);
  });

  it("validates and proxies multipart product upload within the size limit", async () => {
    const form = new FormData();
    form.set("name", "New Shirt");
    form.set("price", "250");
    form.set("stock_quantity", "5");
    form.set("description", "Blue cotton shirt");
    form.set("image", new Blob(["image bytes"], { type: "image/png" }), "shirt.png");

    const response = await fetch(`${appOrigin}/api/seller/products`, {
      method: "POST",
      headers: csrfHeaders(`${cookieName}=${sessionCredential}`),
      body: form,
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).id, 9);
    const call = calls.at(-1);
    assert.equal(call.url, "/api/seller/products");
    assert.match(call.headers["content-type"], /^multipart\/form-data; boundary=/);
    assert.equal(call.headers.authorization, `Bearer ${sessionCredential}`);
    assert.match(call.body.toString("utf8"), /New Shirt/);
  });

  it("preserves PATCH completion status and response body", async () => {
    const response = await fetch(`${appOrigin}/api/seller/orders/23`, {
      method: "PATCH",
      headers: {
        ...csrfHeaders(`${cookieName}=${sessionCredential}`),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "completed" }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { detail: "Already completed." });
    assert.equal(calls.at(-1).method, "PATCH");
    assert.equal(calls.at(-1).url, "/api/seller/orders/23");
  });

  it("rejects oversized uploads before proxying them", async () => {
    const beforeCalls = calls.length;
    const response = await fetch(`${appOrigin}/api/seller/products`, {
      method: "POST",
      headers: {
        ...csrfHeaders(`${cookieName}=${sessionCredential}`),
        "Content-Type": "multipart/form-data; boundary=x",
      },
      body: new Uint8Array(11 * 1024 * 1024),
    });
    assert.equal(response.status, 413);
    assert.equal(calls.length, beforeCalls);
  });

  it("keeps administrator login using the independent cookie API client", async () => {
    const originalFetch = globalThis.fetch;
    const requests = [];
    process.env.NEXT_PUBLIC_API_BASE_URL = backendOrigin;
    globalThis.fetch = async (url, init) => {
      requests.push({ url: String(url), init });
      return Response.json({ success: true, email: "admin@example.test" });
    };
    try {
      const { login } = await importTypeScriptModule("lib/admin/admin-api.ts");
      await login("admin@example.test", "password");
    } finally {
      globalThis.fetch = originalFetch;
      delete process.env.NEXT_PUBLIC_API_BASE_URL;
    }

    assert.equal(requests[0].url, `${backendOrigin}/api/admin/login`);
    assert.equal(requests[0].init.credentials, "include");
    assert.equal(
      requests[0].init.body,
      JSON.stringify({ email: "admin@example.test", password: "password" }),
    );
  });

  it("shows the required expiry message in the seller dashboard UI", async () => {
    const source = await readFile("components/seller/SellerLayoutClient.tsx", "utf8");
    assert.match(
      source,
      /Your seller access has expired\. Request a new access link from Afrisale on WhatsApp\./,
    );
  });

  it("prevents browser-side legacy token and storage authentication from returning", async () => {
    const clientFiles = [
      "lib/api.ts",
      "lib/seller/access-link.ts",
      "lib/seller/auth-context.tsx",
      "components/seller/SellerLayoutClient.tsx",
      "app/seller/access/page.tsx",
      "app/seller/upload/page.tsx",
      "app/seller/catalogue/page.tsx",
      "app/seller/orders/page.tsx",
    ];
    const clientSources = await Promise.all(
      clientFiles.map((file) => readFile(file, "utf8")),
    );
    const source = clientSources.join("\n");

    assert.doesNotMatch(
      source,
      /getAuthToken|afrisale_seller_token|sessionStorage|localStorage|SELLER_ACCESS_TOKEN|\?t=/,
    );
  });
});
