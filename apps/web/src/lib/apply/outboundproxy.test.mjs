import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !path.extname(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        return nextResolve(specifier, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { createDnsPinnedProxy } = await import("./outboundProxy.ts");

test("the browser proxy blocks loopback HTTP and CONNECT destinations", async () => {
  const proxy = await createDnsPinnedProxy();
  const port = new URL(proxy.url).port;
  try {
    const httpStatus = await new Promise((resolve, reject) => {
      const request = http.request({
        host: "127.0.0.1",
        port,
        method: "GET",
        path: "http://127.0.0.1:3000/private",
        headers: { host: "127.0.0.1:3000" },
      }, (response) => {
        response.resume();
        response.on("end", () => resolve(response.statusCode));
      });
      request.on("error", reject);
      request.end();
    });
    assert.equal(httpStatus, 403);

    const connectStatus = await new Promise((resolve, reject) => {
      const request = http.request({
        host: "127.0.0.1",
        port,
        method: "CONNECT",
        path: "127.0.0.1:3000",
      });
      request.on("connect", (response, socket) => {
        socket.destroy();
        resolve(response.statusCode);
      });
      request.on("response", (response) => {
        response.resume();
        response.on("end", () => resolve(response.statusCode));
      });
      request.on("error", reject);
      request.end();
    });
    assert.equal(connectStatus, 403);
  } finally {
    await proxy.close();
  }
});
