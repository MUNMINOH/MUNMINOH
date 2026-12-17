// 프로토타입 한 파일 만들기: public 화면 + 가짜 서버(proto/mock.js) + 예시 데이터(proto/seed.json) → proto/gsc-prototype.html
// 실행: node scripts/proto.mjs  (Claude 아티팩트로 올려 클릭해 보는 용도. 실제 서버·로그인·알림은 없다)
import fs from 'node:fs';
const r = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const mock = r('proto/mock.js').replace('__SEED__', () => r('proto/seed.json')).replace('__RACES__', () => r('public/races.json'));
const html = r('public/index.html')
  .replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n/g, '')
  .replace('<script src="logic.js"></script>', () => `<script>${mock}</script>\n<script>${r('public/logic.js')}</script>`);
if (html.includes('src="logic.js"')) throw new Error('logic.js 를 넣지 못했어요');
fs.writeFileSync(new URL('../proto/gsc-prototype.html', import.meta.url), html);
console.log('proto/gsc-prototype.html', html.length);
