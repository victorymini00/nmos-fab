import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import flow from '../src/data/process_flow.json' with {type: 'json'};
import {
  validateContent, validateEasySteps, validatePersonas, validateCase, validateDebriefRules, METRICS,
} from '../src/systems/contentContract.js';
import {loadContentFiles} from '../scripts/contentFiles.js';

const contentDir = fileURLToPath(new URL('../src/data/content', import.meta.url));
const files = loadContentFiles(contentDir);
const clone = v => structuredClone(v);
const hasError = (result, ...parts) => result.errors.some(e => parts.every(p => e.includes(p)));

// B가 넣은 실제 콘텐츠 파일 전체가 계약을 지키는지 검사합니다. 실패하면 메시지에 틀린 필드 경로가 나옵니다.
test('src/data/content 아래 모든 콘텐츠 파일이 계약을 지킨다', () => {
  const {errors} = validateContent(files, flow);
  assert.deepEqual(errors, [], `\n콘텐츠 계약 위반:\n  ${errors.join('\n  ')}\n`);
});

test('템플릿 예시가 각 파일에 들어 있다', () => {
  assert.ok(files['easy_steps.json'].steps.length >= 1);
  assert.ok(files['personas.json'].personas.length >= 1);
  assert.ok(files['debrief_rules.json'].rules.length >= 1);
  assert.ok(files['cases/case-001.json']);
});

test('easy_steps: 틀린 필드를 경로와 함께 알려준다', () => {
  const data = clone(files['easy_steps.json']);
  const step = data.steps[0];
  step.quiz.answer = 4;
  step.quiz.options.pop();
  step.stageId = 'no-such-stage';
  step.processGroup.name = '산화공정';
  step.explian = ['오타 필드'];
  const r = validateEasySteps(data, flow);
  assert.ok(hasError(r, 'steps[0].quiz.answer', '0~3'));
  assert.ok(hasError(r, 'steps[0].quiz.options', '정확히 4개'));
  assert.ok(hasError(r, 'steps[0].stageId', 'no-such-stage'));
  assert.ok(hasError(r, 'steps[0].processGroup.name', '"산화"'));
  assert.ok(hasError(r, 'steps[0].explian', '알 수 없는 필드'));
});

test('easy_steps: 조건 바꿔보기 값은 실제 레시피 파라미터 범위 안이어야 한다', () => {
  const data = clone(files['easy_steps.json']);
  const op = 'field-oxidation';
  data.steps[0].tryChange = {operationId: op, param: 'temperatureC', value: 5000, note: 'x'};
  assert.ok(hasError(validateEasySteps(data, flow), 'tryChange.value', '920~1100'));
  data.steps[0].tryChange = {operationId: op, param: 'doseCm2', value: 1, note: 'x'};
  assert.ok(hasError(validateEasySteps(data, flow), 'tryChange.param', 'temperatureC'));
  data.steps[0].tryChange = {operationId: 'gate-oxidation', param: 'ambient', value: 'dry', note: 'x'};
  assert.ok(hasError(validateEasySteps(data, flow), 'tryChange.operationId', 'field-oxidation'));
  data.steps[0].tryChange = {operationId: op, param: 'ambient', value: 'steam', note: 'x'};
  assert.ok(hasError(validateEasySteps(data, flow), 'tryChange.value', '"dry"'));
});

test('easy_steps: 같은 스테이지 안 공정별 파라미터를 구분한다 (contact의 minutes)', () => {
  const data = clone(files['easy_steps.json']);
  Object.assign(data.steps[0], {stageId: 'contact', processGroup: {number: 4, name: '식각'}});
  data.steps[0].tryChange = {operationId: 'contact-etch', param: 'minutes', value: 3, note: '덜 식각하면 잔사가 남는다'};
  assert.deepEqual(validateEasySteps(data, flow).errors, []);
  data.steps[0].tryChange.param = 'temperatureC';
  assert.ok(hasError(validateEasySteps(data, flow), 'tryChange.param', 'contact-etch'));
});

test('easy_steps: stageId null은 패키징 설명 단계에서만 허용된다', () => {
  const data = clone(files['easy_steps.json']);
  data.steps[0].stageId = null;
  delete data.steps[0].tryChange;
  assert.ok(hasError(validateEasySteps(data, flow), 'stageId', '패키징'));
  data.steps[0].processGroup = {number: 8, name: '패키징'};
  assert.deepEqual(validateEasySteps(data, flow).errors, []);
});

test('personas: 역할 오타와 중복을 잡는다', () => {
  const data = clone(files['personas.json']);
  data.personas.push({...data.personas[0]}, {role: 'QC', name: 'a', tone: 'b', bias: 'c'});
  const r = validatePersonas(data);
  assert.ok(hasError(r, 'personas[1].role', '두 번'));
  assert.ok(hasError(r, 'personas[2].role', 'QC'));
});

test('case: 조사·증거·원인 id 사이의 연결을 검사한다', () => {
  const data = clone(files['cases/case-001.json']);
  data.departments[0].hidden.unlockBy = ['missing-investigation'];
  data.departments[0].refutedBy = ['missing-evidence'];
  data.actions[0].fixes = 'unknown-cause';
  data.investigations[0].engineCheck = 'not-a-check';
  const r = validateCase(data, 'cases/case-001.json');
  assert.ok(hasError(r, 'departments[0].hidden.unlockBy[0]', 'missing-investigation'));
  assert.ok(hasError(r, 'departments[0].refutedBy[0]', 'missing-evidence'));
  assert.ok(hasError(r, 'actions[0].fixes', 'unknown-cause'));
  assert.ok(hasError(r, 'investigations[0].engineCheck', 'reference'));
  assert.ok(hasError(r, 'actions', '참 원인을 해결하는 조치'));
});

test('case: 기존 INCIDENT를 쓰면 원인 id가 엔진이 아는 값이어야 하고, 파일명과 id가 같아야 한다', () => {
  const data = clone(files['cases/case-001.json']);
  data.trueCause.id = 'furnace-broken';
  const r = validateCase(data, 'cases/case-002.json');
  assert.ok(hasError(r, 'trueCause.id', 'bias, overrun, local'));
  assert.ok(hasError(r, '] id:', 'case-002'));
});

test('case: baseIncident 없이 쓰는 새 사례는 엔진 연결 필드를 쓸 수 없다', () => {
  const data = clone(files['cases/case-001.json']);
  data.baseIncident = null;
  const r = validateCase(data, 'cases/case-001.json');
  assert.ok(hasError(r, 'investigations[0].engineCheck', 'baseIncident'));
  assert.ok(hasError(r, 'actions[0].engineDisposition', 'baseIncident'));
});

test('debrief_rules: 지표 이름·연산자·값 자료형·모드를 검사한다', () => {
  const data = clone(files['debrief_rules.json']);
  data.rules.push(
    {id: 'a', kind: 'good', metric: 'quizscore', op: 'gte', value: 0.8, message: 'x'},
    {id: 'b', kind: 'good', metric: 'judgedCorrectly', op: 'gt', value: 'yes', message: 'x'},
    {id: 'c', kind: 'meh', metric: 'quizScore', op: '>=', value: 0.8, modes: ['hard'], message: 'x'},
  );
  const r = validateDebriefRules(data);
  assert.ok(hasError(r, 'rules[1].metric', 'quizscore'));
  assert.ok(hasError(r, 'rules[2].value', 'boolean'));
  assert.ok(hasError(r, 'rules[2].op', 'eq/neq'));
  assert.ok(hasError(r, 'rules[3].kind'));
  assert.ok(hasError(r, 'rules[3].op', '>='));
  assert.ok(hasError(r, 'rules[3].modes[0]', 'hard'));
});

test('JSON 문법 오류와 필수 파일 누락을 알려준다', () => {
  const r = validateContent({'easy_steps.json': new SyntaxError('Unexpected token }')}, flow);
  assert.ok(r.errors.some(e => e.includes('easy_steps.json') && e.includes('JSON 문법 오류')));
  assert.ok(r.errors.some(e => e.includes('personas.json') && e.includes('파일이 없습니다')));
  assert.ok(r.errors.some(e => e.includes('cases/')));
});

test('CONTRACTS.md 지표 표가 엔진 지표 목록과 일치한다', () => {
  const doc = readFileSync(fileURLToPath(new URL('../docs/CONTRACTS.md', import.meta.url)), 'utf8');
  const section = doc.slice(doc.indexOf('### 사용할 수 있는 지표'), doc.indexOf('## 5.'));
  const documented = [...section.matchAll(/^\| `([A-Za-z]+)` \|/gm)].map(m => m[1]);
  assert.deepEqual([...documented].sort(), Object.keys(METRICS).sort());
});
