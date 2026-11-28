import http from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";
import { normalizeHttpUrl, resolvePublicAddresses } from "../verify/safe-url";

function reject(socket: Duplex, status: number, message: string) {
  if (socket.destroyed) return;
  socket.end(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

async function openTunnel(request: http.IncomingMessage, client: Duplex) {
  const target = normalizeHttpUrl(`http://${request.url ?? ""}`);
  if (!target || (target.port && target.port !== "80" && target.port !== "443")) {
    reject(client, 403, "Forbidden");
    return;
  }
  const addresses = await resolvePublicAddresses(target, 5000);
  if (!addresses?.length) {
    reject(client, 403, "Forbidden");
    return;
  }
  const upstream = net.connect({
    host: addresses[0].address,
    family: addresses[0].family,
    port: Number(target.port || 80),
  });
  const timer = setTimeout(() => upstream.destroy(new Error("Proxy connection timed out")), 5000);
  let connected = false;
  upstream.once("connect", () => {
    connected = true;
    clearTimeout(timer);
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    client.pipe(upstream);
    upstream.pipe(client);
  });
  upstream.once("error", () => {
    clearTimeout(timer);
    if (connected) client.destroy();
    else reject(client, 502, "Bad Gateway");
  });
  client.once("close", () => upstream.destroy());
}

async function forwardHttp(request: http.IncomingMessage, response: http.ServerResponse) {
  const target = normalizeHttpUrl(request.url ?? "");
  if (!target || target.protocol !== "http:") {
    response.writeHead(403).end();
    return;
  }
  const addresses = await resolvePublicAddresses(target, 5000);
  if (!addresses?.length) {
    response.writeHead(403).end();
    return;
  }
  const headers = { ...request.headers };
  delete headers["proxy-connection"];
  delete headers["proxy-authorization"];
  headers.host = target.host;
  const upstream = http.request({
    protocol: "http:",
    hostname: addresses[0].address,
    family: addresses[0].family,
    port: Number(target.port || 80),
    path: `${target.pathname}${target.search}`,
    method: request.method,
    agent: false,
    headers,
  }, (upstreamResponse) => {
    response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
    upstreamResponse.pipe(response);
  });
  const timer = setTimeout(() => upstream.destroy(new Error("Proxy request timed out")), 10000);
  upstream.once("close", () => clearTimeout(timer));
  upstream.once("error", () => {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  });
  request.pipe(upstream);
}

export async function createDnsPinnedProxy(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((request, response) => {
    void forwardHttp(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    });
  });
  server.on("connect", (request, socket) => {
    void openTunnel(request, socket).catch(() => reject(socket, 502, "Bad Gateway"));
  });
  await new Promise<void>((resolve, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    throw new Error("Could not start the private browser network proxy.");
  }
  let closePromise: Promise<void> | null = null;
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => {
      closePromise ??= new Promise<void>((resolve, rejectClose) => {
        server.close((error) => error ? rejectClose(error) : resolve());
      });
      return closePromise;
    },
  };
}
