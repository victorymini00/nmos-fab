// 그래픽 품질 설정 ('auto' | 'low'). 이 브라우저의 localStorage에만 저장합니다.
// URL ?quality=low 는 설정보다 우선합니다(기존 동작 유지).
const KEY = 'nmos-fab-quality';

export function readQuality() {
  try {
    return globalThis.localStorage?.getItem(KEY) === 'low' ? 'low' : 'auto';
  } catch {
    return 'auto';
  }
}

export function writeQuality(value) {
  try {
    if (value === 'low') globalThis.localStorage?.setItem(KEY, 'low');
    else globalThis.localStorage?.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}

export const startsLowQuality = (search = globalThis.location?.search ?? '') =>
  new URLSearchParams(search).get('quality') === 'low' || readQuality() === 'low';
