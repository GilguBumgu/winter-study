// 3-way 병합: 두 기기가 동기화 사이에 둘 다 고쳤을 때 쓴다.
// base = 마지막으로 서로 맞췄던 상태, local = 이 기기, remote = 서버
// - 한쪽만 바뀐 값은 바뀐 쪽을 따르고
// - 둘 다 바뀐 객체는 키 단위로, id가 있는 목록(세션·할 일·교재·강좌)은 항목 단위로 다시 병합
// - 같은 칸을 둘 다 다르게 고친 경우에만 이 기기(local) 값을 남긴다
type J = unknown;

const isObj = (x: J): x is Record<string, J> => !!x && typeof x === 'object' && !Array.isArray(x);
const isIdList = (x: J): x is { id: string }[] =>
  Array.isArray(x) && x.every((v) => isObj(v) && typeof v.id === 'string');

export function deepEqual(a: J, b: J): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as J[];
    return a.length === bb.length && a.every((v, i) => deepEqual(v, bb[i]));
  }
  const ao = a as Record<string, J>, bo = b as Record<string, J>;
  const ak = Object.keys(ao).filter((k) => ao[k] !== undefined);
  const bk = Object.keys(bo).filter((k) => bo[k] !== undefined);
  return ak.length === bk.length && ak.every((k) => deepEqual(ao[k], bo[k]));
}

export function merge3<T>(base: T, local: T, remote: T): T {
  return m(base, local, remote) as T;
}

function m(b: J, l: J, r: J): J {
  if (deepEqual(l, r)) return l;
  if (deepEqual(l, b)) return r;
  if (deepEqual(r, b)) return l;
  if (isObj(l) && isObj(r)) {
    const bo = isObj(b) ? b : {};
    const out: Record<string, J> = {};
    for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
      const v = m(bo[k], l[k], r[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (isIdList(l) && isIdList(r)) {
    const byId = (xs: { id: string }[]) => new Map(xs.map((x) => [x.id, x]));
    const bm = isIdList(b) ? byId(b) : new Map<string, { id: string }>();
    const lm = byId(l), rm = byId(r);
    const order = [...r.map((x) => x.id), ...l.map((x) => x.id).filter((id) => !rm.has(id))];
    const out: J[] = [];
    for (const id of order) {
      const v = m(bm.get(id), lm.get(id), rm.get(id));
      if (v !== undefined) out.push(v);
    }
    return out;
  }
  return l;
}
