// 하드 사례 목록. 브라우저에서는 src/ui/caseLoader.js가, 테스트에서는 파일을 읽어 등록합니다.
// 엔진은 Lot에 사례 id만 저장하고, 동작을 처리할 때마다 여기서 사례 데이터를 찾습니다.
const cases = new Map();

export function registerCases(list) {
  for (const data of list) cases.set(data.id, data);
}
export const getCase = id => cases.get(id) ?? null;
export const listCases = () => [...cases.values()].sort((a, b) => a.id.localeCompare(b.id));
export const caseData = state => (state.case ? getCase(state.case.id) : null);
