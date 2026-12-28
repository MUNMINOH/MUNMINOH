// public/ 파일을 Worker 코드 안에 넣는다(worker/static.gen.ts 생성, 저장소에는 안 올림).
// 정적 파일 업로드(assets) 대신 쓰는 이유: 이 작업 환경의 Cloudflare 연결이 업로드 전용 토큰을 바꿔 끼워 업로드가 막힘.
// shortcut: 파일이 몇 MB 를 넘으면 Worker 크기 한도에 걸린다. 그때는 [assets] 로 되돌리고 CI 에서 배포할 것
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../public/', import.meta.url);
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json', png: 'image/png', apk: 'application/vnd.android.package-archive' };
const files = {};
for (const f of readdirSync(dir)) {
  const type = TYPES[f.split('.').pop()];
  if (type) files['/' + f] = { type, b64: readFileSync(new URL(f, dir)).toString('base64') };
}
writeFileSync(new URL('../worker/static.gen.ts', import.meta.url), `// 자동 생성(scripts/embed.mjs). 고치지 말 것.\nexport const FILES: Record<string, { type: string; b64: string }> = ${JSON.stringify(files)};\n`);
console.log('embedded', Object.keys(files).length, 'files');
