import {test} from 'node:test';
import assert from 'node:assert/strict';
import flow from '../src/data/process_flow.json' with {type: 'json'};
import {applyAction, createLot, currentTask, canRestartPhoto, rollbackOptions, photoRestarts} from '../src/systems/runsheet.js';
import {createPersistence} from '../src/systems/storage.js';
import {equipmentPanel} from '../src/ui/processPanels.js';
import {rollbackSection} from '../src/ui/rollbackPanel.js';
import {playThrough, defaultInput} from './flowHelpers.js';

const at = '2026-11-30T05:00:00Z';
const go = (s, a) => applyAction(s, flow, a, at);
const lot = mode => (mode ? go(createLot(), {type: 'set-mode', mode}) : createLot());

// 현재 작업 장비의 패널 HTML (레시피 입력칸 확인용)
function panelFor(state) {
  const op = currentTask(state, flow).operation;
  return equipmentPanel({id: op.equipmentId, name: op.equipmentId, label: op.equipmentId}, state, flow);
}

test('노멀: 레시피 입력칸이 비어 있고, 기존 동작은 정답값으로 채운다', () => {
  const normal = playThrough({untilStage: 1, initial: lot('normal')}).state;
  const html = panelFor(normal);
  assert.match(html, /name="temperatureC"[^>]*value=""/);
  assert.match(html, /<option value="" disabled selected>선택<\/option>/);
  const legacy = playThrough({untilStage: 1}).state;
  assert.match(panelFor(legacy), /name="temperatureC"[^>]*value="1000"/);
});

test('이지: 레시피가 정답값으로 고정된다', () => {
  const easy = playThrough({untilStage: 1, initial: lot('easy')}).state;
  const html = panelFor(easy);
  assert.match(html, /name="temperatureC"[^>]*value="1000"[^>]*readonly/);
  assert.doesNotMatch(html, /<option value="dry"/, '선택지는 정답만 남는다');
});

test('포토 재작업 횟수 제한을 설정에서 읽는다 (이지 0회, 노멀 무제한)', () => {
  // Active 포토 단계 중간(코팅 후)으로 이동
  const midPhoto = mode => {
    let s = playThrough({untilStage: 2, initial: lot(mode)}).state;
    for (let i = 0; i < 6 && !s.photo; i++) {
      const op = currentTask(s, flow).operation;
      s = go(s, {type: 'execute', equipmentId: op.equipmentId, input: defaultInput(s, op)});
      if (!s.photo) s = go(s, {type: 'sign', equipmentId: op.equipmentId, name: 'QA'});
    }
    return s;
  };
  const normal = midPhoto('normal');
  assert.ok(normal.photo, '포토 공정 중이어야 한다');
  assert.equal(canRestartPhoto(normal, flow), true);
  const again = go(normal, {type: 'restart-photo', equipmentId: 'coater'});
  assert.equal(photoRestarts(again), 1);
  const easy = midPhoto('easy');
  assert.equal(canRestartPhoto(easy, flow), false);
  assert.throws(() => go(easy, {type: 'restart-photo', equipmentId: 'coater'}));
});

test('이지: 같은 공정을 다시 실행할 수 없다', () => {
  let s = playThrough({untilStage: 1, initial: lot('easy')}).state;
  const op = currentTask(s, flow).operation;
  s = go(s, {type: 'execute', equipmentId: op.equipmentId, input: defaultInput(s, op)});
  assert.throws(() => go(s, {type: 'execute', equipmentId: op.equipmentId, input: defaultInput(s, op)}), /다시 실행/);
});

test('노멀: 끝낸 단계로 1회 되돌리면 웨이퍼 상태는 복원되고 장비 상태·기록·감점은 남는다', () => {
  let s = playThrough({untilStage: 2, initial: lot('normal')}).state; // 세정·Field 산화 완료
  const atStage2 = structuredClone(s);
  const options = rollbackOptions(s, flow);
  assert.equal(options.reason, null);
  assert.deepEqual(options.stages.map(st => st.id), ['clean', 'field-oxide']);

  const recordsBefore = s.records.length, penaltyBefore = s.penaltyPoints;
  s = go(s, {type: 'rollback', stageId: 'field-oxide'});
  assert.equal(currentTask(s, flow).stage.id, 'field-oxide');
  assert.equal(s.fieldOxideNm, createLot().fieldOxideNm, '산화 전 두께로 돌아간다');
  assert.equal(s.cleaned, atStage2.cleaned, '세정은 유지된다');
  assert.deepEqual(s.metrology, atStage2.metrology, '장비 상태는 되돌리지 않는다');
  assert.equal(s.records.length, recordsBefore + 1, '이전 기록은 지우지 않고 되돌리기 기록을 추가');
  assert.ok(s.records.filter(r => r.stageNumber === 1 && r.operationId !== 'rollback').every(r => r.superseded));
  assert.ok(s.penaltyPoints > penaltyBefore);
  assert.equal(s.rollbacks, 1);

  // 다시 진행할 수 있고, 두 번째 되돌리기는 막힌다
  s = playThrough({untilStage: 2, initial: s}).state;
  assert.equal(currentTask(s, flow).stage.id, 'active-photo');
  assert.match(rollbackOptions(s, flow).reason, /모두 썼습니다/);
  assert.throws(() => go(s, {type: 'rollback', stageId: 'clean'}), /모두 썼습니다/);
});

test('되돌리기는 기존 동작·하드에서는 꺼져 있고, 퀘스트 Lot에서는 쓸 수 없다', () => {
  const legacy = playThrough({untilStage: 2}).state;
  assert.equal(legacy.checkpoints, undefined, '기존 동작에서는 스냅샷을 만들지 않는다');
  assert.throws(() => go(legacy, {type: 'rollback', stageId: 'clean'}), /쓸 수 없습니다/);
  assert.equal(rollbackSection(legacy, flow), '');
  const quest = playThrough({untilStage: 1, initial: go(lot('normal'), {type: 'start-incident', cause: 'bias'})}).state;
  assert.match(rollbackOptions(quest, flow).reason, /퀘스트/);
});

test('되돌리기는 저장 후 불러오기에서도 같은 결과로 재생된다', () => {
  const data = {};
  const storage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: k => { delete data[k]; }};
  const p = createPersistence(() => storage, flow);
  p.load();
  const {events, state: before} = playThrough({untilStage: 2, initial: lot('normal')});
  p.record({type: 'set-mode', mode: 'normal'}, at);
  for (const e of events) p.record(e, at);
  p.record({type: 'rollback', stageId: 'field-oxide'}, at);
  const live = go(before, {type: 'rollback', stageId: 'field-oxide'});
  const {state, notice} = createPersistence(() => storage, flow).load();
  assert.equal(notice, null);
  assert.equal(state.rollbacks, 1);
  assert.equal(state.cursor, live.cursor);
  assert.equal(state.fieldOxideNm, live.fieldOxideNm);
});

test('노멀: 돌발 상황 경고가 뜨면 엔진이 자동으로 HOLD한다 (기존 동작은 수동)', () => {
  const toAlarm = mode => {
    let s = go(lot(mode), {type: 'start-incident', cause: 'overrun'});
    s = playThrough({untilStage: 1, initial: s}).state;
    s = go(s, {type: 'execute', equipmentId: 'furnace', input: defaultInput(s, currentTask(s, flow).operation)});
    return go(s, {type: 'measure', equipmentId: 'metrology'});
  };
  const normal = toAlarm('normal');
  assert.equal(normal.incident.phase, 'hold');
  assert.equal(normal.records.at(-1).stageTitle, 'Lot 자동 HOLD');
  const legacy = toAlarm(null);
  assert.equal(legacy.incident.phase, 'alarm');
});
