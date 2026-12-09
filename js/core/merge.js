// 백업 불러오기 병합 판정. 운행과 사진에 같이 쓴다.
// 지우는 일은 없다: 더 최신 쪽이 이긴다 (삭제 표시 deletedAt도 updatedAt을 갱신한다).
export function decideMerge(local, incoming) {
  if (!local) return 'add';
  return incoming.updatedAt > local.updatedAt ? 'update' : 'skip';
}
