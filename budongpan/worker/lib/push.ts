// 웹 푸시 (RFC 8030 전송, RFC 8291 암호화 aes128gcm, RFC 8292 VAPID) — 외부 라이브러리 없이 WebCrypto 로만.
// 휴대폰·PC 브라우저와 홈 화면 앱(안드로이드·아이폰 iOS 16.4+)이 받는 알림이에요.
// 서버 열쇠(VAPID)는 처음 쓸 때 만들어 DB(app_keys)에 넣어 두고 계속 같은 걸 써요.

const enc = new TextEncoder();

export const b64u = (buf: ArrayBuffer | Uint8Array) => {
  const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const x of a) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const unb64u = (s: string) => {
  const t = s.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "=".repeat((4 - (t.length % 4)) % 4)), (ch) => ch.charCodeAt(0));
};
const concat = (...xs: Uint8Array[]) => {
  const out = new Uint8Array(xs.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of xs) {
    out.set(x, o);
    o += x.length;
  }
  return out;
};
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) => {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
};

// 공개키(65바이트, 04|x|y) + 비밀값 d → JWK
export const jwkFrom = (pub: Uint8Array, d?: Uint8Array): JsonWebKey => ({
  kty: "EC", crv: "P-256", x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ...(d ? { d: b64u(d) } : {}), ext: true,
});

export type Sub = { endpoint: string; p256dh: string; auth: string };

// RFC 8291: 받는 기기의 공개키·인증값으로 내용을 암호화한 요청 본문을 만들어요.
// test 는 표준 예시 값으로 확인할 때만 씀 (보내는 쪽 열쇠·salt 고정)
export async function encryptPayload(
  plaintext: Uint8Array,
  sub: { p256dh: string; auth: string },
  test?: { asPublic: Uint8Array; asPrivate: Uint8Array; salt: Uint8Array },
) {
  const uaPublic = unb64u(sub.p256dh);
  const authSecret = unb64u(sub.auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error("bad subscription keys");
  let asPublic: Uint8Array;
  let asPriv: CryptoKey;
  if (test) {
    asPublic = test.asPublic;
    asPriv = await crypto.subtle.importKey("jwk", jwkFrom(test.asPublic, test.asPrivate), { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  } else {
    const kp = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", kp.publicKey)) as ArrayBuffer);
    asPriv = kp.privateKey;
  }
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey } as unknown as Parameters<SubtleCrypto["deriveBits"]>[0], asPriv, 256));
  const keyInfo = concat(enc.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdh, keyInfo, 32);
  const salt = test?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(plaintext, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 0x10, 0]); // 레코드 크기 4096
  return concat(salt, rs, new Uint8Array([65]), asPublic, cipher);
}

// RFC 8292: 푸시 서비스에 '이 서버가 보낸다'고 서명한 토큰
export async function vapidHeader(endpoint: string, keys: { publicKey: string; privateJwk: JsonWebKey }, subject: string, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey("jwk", keys.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${keys.publicKey}`;
}

export async function makeVapidKeys() {
  const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const pub = new Uint8Array((await crypto.subtle.exportKey("raw", kp.publicKey)) as ArrayBuffer);
  const jwk = (await crypto.subtle.exportKey("jwk", kp.privateKey)) as JsonWebKey;
  return { publicKey: b64u(pub), privateJwk: jwk };
}

// 아무 주소로나 요청을 보내지 않도록, 알려진 푸시 서비스 주소만 받아요
const PUSH_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export function validEndpoint(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 1000) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && PUSH_HOSTS.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

export type PushMessage = { title: string; body: string; url: string; tag?: string };

// 보내기: 200·201 = 성공, 404·410 = 그 기기 구독이 끝남(지워야 함)
export async function sendPush(sub: Sub, msg: PushMessage, keys: { publicKey: string; privateJwk: JsonWebKey }, subject = "mailto:admin@budongpan.com") {
  const body = await encryptPayload(enc.encode(JSON.stringify(msg)), sub);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidHeader(sub.endpoint, keys, subject),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(3 * 24 * 3600),
      Urgency: "normal",
      ...(msg.tag ? { Topic: msg.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) } : {}),
    },
    body,
  });
  return { status: res.status, gone: res.status === 404 || res.status === 410 };
}
