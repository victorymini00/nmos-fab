import {test} from 'node:test';
import assert from 'node:assert/strict';
import config from '../src/data/difficulty.json' with {type: 'json'};
import {validateDifficulty, rulesFor, rulesForMode, modeList, withinLimit, MODES} from '../src/systems/difficulty.js';
import {createLot} from '../src/systems/runsheet.js';

const clone = v => structuredClone(v);

test('difficulty.json이 형식 검사를 통과한다', () => {
  assert.deepEqual(validateDifficulty(config), []);
});

test('모드가 없으면 기존 게임 동작(defaults)을 쓴다 — 기존 저장 데이터 호환', () => {
  const rules = rulesFor(createLot());
  assert.equal(rules.recipe.prefill, 'target');
  assert.equal(rules.recipe.locked, false);
  assert.equal(rules.alignment.showNumbers, 'live');
  assert.equal(rules.metrology.autoMeasure, false);
  assert.equal(rules.rework.sameOperation, true);
  assert.equal(rules.rework.photoRestartLimit, null);
  assert.equal(rules.rework.rollbackLimit, 0);
  assert.equal(rules.hold.autoOnFail, false);
  assert.equal(rulesFor(undefined), rules);
});

test('네 모드가 있고 시작 화면용 이름·설명을 준다', () => {
  assert.deepEqual(MODES, ['easy', 'normal', 'hard', 'lab']);
  for (const m of modeList()) assert.ok(m.label && m.goal && m.summary);
});

test('이지: 레시피 고정, 자동 계측, 조건 바꿔보기', () => {
  const r = rulesForMode('easy');
  assert.equal(r.recipe.locked, true);
  assert.equal(r.metrology.autoMeasure, true);
  assert.equal(r.tryChange.enabled, true);
  assert.equal(r.alignment.showNumbers, 'live');
});

test('노멀: 레시피 빈칸, 정렬 숫자는 노광 후 공개, 다른 공정 되돌리기 1회, 자동 HOLD', () => {
  const r = rulesFor({mode: 'normal'});
  assert.equal(r.recipe.prefill, 'blank');
  assert.equal(r.alignment.showNumbers, 'after-exposure');
  assert.equal(r.rework.photoRestartLimit, null);
  assert.equal(r.rework.rollbackLimit, 1);
  assert.equal(r.hold.autoOnFail, true);
  assert.equal(r.guidance.nextStepHint, true);
});

test('하드: 안내와 자동 HOLD 없음', () => {
  const r = rulesForMode('hard');
  assert.equal(r.recipe.prefill, 'blank');
  assert.equal(r.hold.autoOnFail, false);
  assert.equal(r.guidance.nextStepHint, false);
  assert.equal(r.guidance.showSpecVerdict, false);
});

test('모드 덮어쓰기는 다른 스위치와 defaults를 바꾸지 않는다', () => {
  assert.equal(rulesForMode('easy').rework.rollbackLimit, 0);
  assert.equal(rulesForMode(null).recipe.locked, false);
  assert.throws(() => { rulesForMode('easy').recipe.locked = false; });
});

test('알 수 없는 모드는 오류', () => {
  assert.throws(() => rulesForMode('expert'), /알 수 없는 모드/);
});

test('형식 검사기가 틀린 스위치를 경로와 함께 알려준다', () => {
  const bad = clone(config);
  bad.modes.normal.rules.recipe.prefill = 'empty';
  bad.modes.normal.rules.rework.rollbackLimit = -1;
  bad.modes.hard.rules.alignmnet = {showNumbers: 'never'};
  delete bad.defaults.hold;
  bad.modes.lab.label = '';
  const errors = validateDifficulty(bad);
  const has = (...parts) => errors.some(e => parts.every(p => e.includes(p)));
  assert.ok(has('modes.normal.rules.recipe.prefill', '"blank"'));
  assert.ok(has('modes.normal.rules.rework.rollbackLimit', 'null'));
  assert.ok(has('modes.hard.rules.alignmnet', '알 수 없는'));
  assert.ok(has('defaults.hold', '없습니다'));
  assert.ok(has('modes.lab.label'));
});

test('횟수 제한 도우미', () => {
  assert.equal(withinLimit(null, 99), true);
  assert.equal(withinLimit(1, 0), true);
  assert.equal(withinLimit(1, 1), false);
  assert.equal(withinLimit(0, 0), false);
});
