function planBatches(elements, { maxGroups = 8, maxElements = 48, maxCharacters = 18000 } = {}) {
  const groups = new Map();
  for (const element of elements) {
    if (!groups.has(element.group_id)) groups.set(element.group_id, []);
    groups.get(element.group_id).push(element);
  }
  const batches = [];
  let batch = [], count = 0, characters = 0;
  for (const [group_id, members] of groups) {
    if (!members.some(e => ['button', 'a', 'input', 'select'].includes(e.tag) || ['button', 'a', 'input', 'select', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p'].includes(e.tag) && String(e.text || e.label || '').trim())) continue;
    const group = { group_id, elements: members };
    const size = JSON.stringify(group).length;
    if (batch.length && (batch.length >= maxGroups || count + members.length > maxElements || characters + size > maxCharacters)) {
      batches.push(batch); batch = []; count = 0; characters = 0;
    }
    batch.push(group); count += members.length; characters += size;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

async function mapConcurrent(items, concurrency, operation) {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) throw new Error('Concurrency must be an integer from 1 to 4.');
  const results = new Array(items.length);
  let next = 0, failure;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (!failure && next < items.length) {
      const index = next++;
      try { results[index] = await operation(items[index], index); }
      catch (error) { failure = error; }
    }
  }));
  if (failure) throw failure;
  return results;
}
module.exports = { planBatches, mapConcurrent };
