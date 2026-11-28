import http from "node:http";
import dns from "node:dns/promises";
import net from "node:net";
import https from "node:https";
import tls from "node:tls";

const ALLOWED_PORTS = new Set(["", "80", "443"]);
const MAX_BYTES = 2_000_000;
type TlsWithSystemCertificates = typeof tls & {
  getCACertificates?: (type: "system") => readonly string[];
};
const tlsWithSystemCertificates = tls as TlsWithSystemCertificates;
const trustedCertificates = [
  ...tls.rootCertificates,
  ...(tlsWithSystemCertificates.getCACertificates?.("system") ?? []),
];

function isPrivateAddress(address: string): boolean {
  if (net.isIP(address) === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  }
  if (net.isIP(address) === 6) {
    const normalized = address.toLowerCase();
    const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    const mappedHex = normalized.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const high = Number.parseInt(mappedHex[1], 16);
      const low = Number.parseInt(mappedHex[2], 16);
      return isPrivateAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
    }
    return normalized === "::1" ||
      normalized === "::" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb") ||
      normalized.startsWith("ff") ||
      normalized.startsWith("2001:db8:");
  }
  return true;
}

export function normalizeHttpUrl(value: string): URL | null {
  try {
    const trimmed = value.trim();
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) return null;
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (!ALLOWED_PORTS.has(url.port)) return null;
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) return null;
    if (net.isIP(hostname) && isPrivateAddress(hostname)) return null;
    url.hostname = hostname;
    return url;
  } catch {
    return null;
  }
}

export async function validateRemoteUrl(value: string): Promise<URL | null> {
  const url = normalizeHttpUrl(value);
  if (!url) return null;
  return await resolvePublicAddresses(url) ? url : null;
}

async function resolvePublicAddresses(url: URL): Promise<{ address: string; family: number }[] | null> {
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const literalFamily = net.isIP(hostname);
  if (literalFamily) return isPrivateAddress(hostname) ? null : [{ address: hostname, family: literalFamily }];
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length || records.some((record) => isPrivateAddress(record.address))) return null;
    return records.map(({ address, family }) => ({ address, family }));
  } catch {
    return null;
  }
}

interface SafeResponse {
  status: number;
  location: string | null;
  contentType: string;
  contentLength: string | null;
  body: Buffer;
}

function requestPinned(url: URL, address: { address: string; family: number }, timeoutMs: number): Promise<SafeResponse> {
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error, response?: SafeResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else if (response) resolve(response);
      else reject(new Error("Empty response"));
    };
    const request = (url.protocol === "https:" ? https : http).request({
      protocol: url.protocol,
      hostname: address.address,
      family: address.family,
      port: url.port || undefined,
      path: `${url.pathname}${url.search}`,
      method: "GET",
      agent: false,
      servername: net.isIP(hostname) ? undefined : hostname,
      ca: trustedCertificates,
      headers: {
        Host: url.host,
        "User-Agent": "LwaziVerifier/1.0",
        Accept: "text/html,text/plain,application/xhtml+xml",
        "Accept-Encoding": "identity",
      },
    }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer | string) => {
        const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += data.length;
        if (size > MAX_BYTES) {
          request.destroy(new Error("Response too large"));
          return;
        }
        chunks.push(data);
      });
      response.on("end", () => finish(undefined, {
        status: response.statusCode ?? 0,
        location: typeof response.headers.location === "string" ? response.headers.location : null,
        contentType: String(response.headers["content-type"] ?? ""),
        contentLength: typeof response.headers["content-length"] === "string" ? response.headers["content-length"] : null,
        body: Buffer.concat(chunks),
      }));
      response.on("error", (error) => finish(error));
    });
    const timer = setTimeout(() => request.destroy(new Error("Request timed out")), timeoutMs);
    request.on("error", (error) => finish(error));
    request.end();
  });
}

export async function safeFetchText(value: string, options: { timeoutMs?: number } = {}): Promise<{ url: string; text: string }> {
  let current = normalizeHttpUrl(value);
  if (!current) throw new Error("Unsafe or unsupported URL");
  let finalUrl = current.toString();

  for (let redirects = 0; redirects < 5; redirects++) {
    const addresses = await resolvePublicAddresses(current);
    if (!addresses?.length) throw new Error("Unsafe or unsupported URL");
    const response = await requestPinned(current, addresses[0], options.timeoutMs ?? 8000);
    if (response.status >= 300 && response.status < 400) {
      if (!response.location) throw new Error("Redirect had no destination");
      const next = normalizeHttpUrl(new URL(response.location, current).toString());
      if (!next) throw new Error("Redirect target is unsafe");
      current = next;
      finalUrl = current.toString();
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new Error(`HTTP ${response.status}`);
    const contentType = response.contentType;
    if (!/(text\/html|text\/plain|application\/xhtml\+xml)/i.test(contentType)) throw new Error("Unsupported content type");
    const length = Number(response.contentLength ?? 0);
    if (length > MAX_BYTES) throw new Error("Response too large");
    return { url: finalUrl, text: new TextDecoder("utf-8").decode(response.body) };
  }
  throw new Error("Too many redirects");
}
