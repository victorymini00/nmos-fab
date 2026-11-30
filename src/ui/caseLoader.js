// 브라우저용: src/data/content/cases/*.json을 모두 읽어 사례 목록에 등록합니다.
// B가 사례 파일만 추가하면 목록에 나타납니다. 형식이 틀린 파일은 콘솔에 알리고 건너뜁니다.
import {registerCases} from '../systems/caseRegistry.js';
import {validateCase} from '../systems/contentContract.js';

const files = import.meta.glob('../data/content/cases/case-*.json', {eager: true, import: 'default'});
const valid = [];
for (const [path, data] of Object.entries(files)) {
  const name = `cases/${path.split('/').pop()}`;
  const {errors} = validateCase(data, name);
  if (errors.length) console.error(`사례 파일 형식 오류로 건너뜀:\n${errors.join('\n')}`);
  else valid.push(data);
}
registerCases(valid);
