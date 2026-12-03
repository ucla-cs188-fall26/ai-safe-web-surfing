const { test } = require('node:test');
const assert = require('node:assert/strict');
const { classifyDarkPatterns } = require('../dark-pattern-model.js');

test('flags curiosity gaps and explains them', () => {
  const result = classifyDarkPatterns("You won't believe what happens next");
  assert.equal(result.findings[0].label, 'Clickbait');
  assert.ok(result.findings[0].reasons.length);
});

test('requires combined evidence for generic sensational adjectives', () => {
  assert.equal(classifyDarkPatterns('A terrifying storm approaches the coast').findings.length, 0);
  assert.ok(classifyDarkPatterns('Terrifying storm approaches!!').findings.some(f => f.label === 'Sensationalism'));
});

test('distinguishes extraordinary promises from urgency pressure', () => {
  const labels = classifyDarkPatterns('Guaranteed profits! Act now').findings.map(f => f.label);
  assert.deepEqual(labels, ['Potentially misleading wording', 'Urgency pressure']);
});

test('ordinary news and invalid inputs have no findings', () => {
  for (const text of [null, {}, '', 'City council approves new public transit budget', 'NASA shares new images of Mars', 'Scientists publish results of clinical trial']) {
    assert.equal(classifyDarkPatterns(text).findings.length, 0);
  }
});

test('bounds input and does not retain state between predictions', () => {
  assert.ok(classifyDarkPatterns('x'.repeat(1000)).text.length <= 500);
  const text = "You won't believe this one weird trick";
  assert.deepEqual(classifyDarkPatterns(text), classifyDarkPatterns(text));
});

