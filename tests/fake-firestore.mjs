// A small stand-in for Firestore's REST answers, shared by the robot tests.
export const enc = (v) => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
};
export const doc = (col, id, data) => ({ name: 'projects/p/databases/(default)/documents/' + col + '/' + id, fields: enc(data).mapValue.fields });

const plain = (v) => (!v ? undefined : 'integerValue' in v ? Number(v.integerValue) : Object.values(v)[0]);
const compare = {
  GREATER_THAN: (a, b) => a > b,
  GREATER_THAN_OR_EQUAL: (a, b) => a >= b,
  LESS_THAN_OR_EQUAL: (a, b) => a <= b,
  NOT_EQUAL: (a, b) => a !== b
};

/** Runs one structured query over a list of documents: filters, order and limit, as Firestore would. */
export function runQuery(docs, query) {
  const filters = query.where.compositeFilter ? query.where.compositeFilter.filters : [query.where];
  let out = (docs || []).filter((d) => filters.every(({ fieldFilter: f }) => {
    const have = plain(d.fields[f.field.fieldPath]);
    const want = plain(f.value);
    return have !== undefined && typeof have === typeof want && compare[f.op](have, want);
  }));
  const order = query.orderBy && query.orderBy[0];
  if (order) out = [...out].sort((a, b) => plain(b.fields[order.field.fieldPath]) - plain(a.fields[order.field.fieldPath]));
  if (query.limit) out = out.slice(0, query.limit);
  return out.length ? out.map((d) => ({ document: d })) : [{ readTime: 'now' }];
}
