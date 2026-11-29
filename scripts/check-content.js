// 사용법: npm run check:content
// 콘텐츠 파일이 docs/CONTRACTS.md 계약에 맞는지 검사하고 틀린 곳을 알려줍니다.
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {validateContent} from '../src/systems/contentContract.js';
import {loadContentFiles} from './contentFiles.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const flow = JSON.parse(readFileSync(`${root}src/data/process_flow.json`, 'utf8'));
const files = loadContentFiles(`${root}src/data/content`);
const {errors, warnings} = validateContent(files, flow);

console.log(`검사한 파일 ${Object.keys(files).length}개: ${Object.keys(files).join(', ')}`);
for (const w of warnings) console.log(`  ⚠ ${w}`);
for (const e of errors) console.log(`  ✗ ${e}`);
if (errors.length) {
  console.log(`\n오류 ${errors.length}개. 위 경로의 필드를 고친 뒤 다시 실행하세요.`);
  process.exit(1);
}
console.log(`\n통과 (경고 ${warnings.length}개)`);
