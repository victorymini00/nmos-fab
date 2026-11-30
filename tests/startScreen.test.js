import {test} from 'node:test';
import assert from 'node:assert/strict';
import flow from '../src/data/process_flow.json' with {type: 'json'};
import {applyAction, createLot} from '../src/systems/runsheet.js';
import {createPersistence} from '../src/systems/storage.js';
import {rulesFor} from '../src/systems/difficulty.js';
import {startScreenHtml, savedLotSummary, UNAVAILABLE} from '../src/ui/startScreen.js';
import {STORAGE} from '../src/constants.js';

const memoryStorage = (initial = {}) => {
  const data = {...initial};
  return {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: k => { delete data[k]; }, data};
};
const at = '2026-11-30T04:00:00.000Z';
const clean = {type: 'execute', equipmentId: 'etcher'};

test('set-mode: 새 Lot에 모드를 기록하고 규칙이 그 모드를 따른다', () => {
  const state = applyAction(createLot(), flow, {type: 'set-mode', mode: 'normal'}, at);
  assert.equal(state.mode, 'normal');
  assert.equal(rulesFor(state).recipe.prefill, 'blank');
  assert.equal(state.records.length, 0, '모드 선택은 공정 기록을 남기지 않는다');
});

test('set-mode: 공정을 시작한 뒤나 두 번째로는 바꿀 수 없고, 없는 모드는 거부한다', () => {
  const moded = applyAction(createLot(), flow, {type: 'set-mode', mode: 'easy'}, at);
  assert.throws(() => applyAction(moded, flow, {type: 'set-mode', mode: 'normal'}, at), /새 Lot/);
  const started = applyAction(createLot(), flow, clean, at);
  assert.throws(() => applyAction(started, flow, {type: 'set-mode', mode: 'easy'}, at), /새 Lot/);
  assert.throws(() => applyAction(createLot(), flow, {type: 'set-mode', mode: 'expert'}, at), /알 수 없는 모드/);
});

test('모드는 저장 후 불러오기에서도 유지된다', () => {
  const storage = memoryStorage();
  const p = createPersistence(() => storage, flow);
  p.load();
  p.record({type: 'set-mode', mode: 'normal'}, at);
  p.record(clean, at);
  const {state, notice} = createPersistence(() => storage, flow).load();
  assert.equal(notice, null);
  assert.equal(state.mode, 'normal');
  assert.equal(state.records.length, 1);
});

test('모드 선택 이전의 기존 저장 데이터도 그대로 불러와지고 기존 동작을 쓴다', () => {
  const old = JSON.stringify({version: STORAGE.version, events: [{action: clean, at}]});
  const storage = memoryStorage({[STORAGE.key]: old});
  const {state, notice} = createPersistence(() => storage, flow).load();
  assert.equal(notice, null);
  assert.equal(state.mode, undefined);
  assert.equal(state.records.length, 1);
  assert.equal(rulesFor(state).recipe.prefill, 'target');
});

test('시작 화면: 저장이 없으면 이어하기가 없고, 있으면 모드와 위치를 보여준다', () => {
  assert.equal(savedLotSummary(createLot(), flow), null);
  assert.doesNotMatch(startScreenHtml(createLot(), flow), /data-action="resume"/);

  const moded = applyAction(applyAction(createLot(), flow, {type: 'set-mode', mode: 'normal'}, at), flow, clean, at);
  const summary = savedLotSummary(moded, flow);
  assert.equal(summary.modeLabel, '노멀');
  const html = startScreenHtml(moded, flow);
  assert.match(html, /data-action="resume"/);
  assert.match(html, /노멀/);

  const legacy = applyAction(createLot(), flow, clean, at);
  assert.equal(savedLotSummary(legacy, flow).modeLabel, '기존 진행(모드 선택 전)');
});

test('시작 화면: 네 모드 카드, 준비 중 모드는 비활성, 덮어쓰기 확인 문구', () => {
  const html = startScreenHtml(createLot(), flow, {confirmMode: 'easy'});
  for (const mode of ['easy', 'normal', 'hard', 'lab']) assert.match(html, new RegExp(`data-mode="${mode}"`));
  for (const mode of Object.keys(UNAVAILABLE)) assert.match(html, new RegExp(`data-mode="${mode}" disabled`));
  assert.match(html, /한 번 더 누르세요/);
  assert.match(html, /그래픽 품질/);
  assert.match(html, /API 키/);
  assert.match(html, /시뮬레이터 기반/);
});
