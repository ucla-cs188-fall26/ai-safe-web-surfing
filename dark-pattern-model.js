/* Local, hand-weighted English language classifier. Scores are not probabilities. */
function classifyDarkPatterns(input) {
  const text = typeof input === 'string' ? input.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
  const rules = [
    ['Clickbait', /\b(you (?:won't|will not) believe|what happens next|will shock you|this one (?:simple |weird )?trick|they don't want you to know)\b/i, 3, 'Withholds information to provoke a click.'],
    ['Clickbait', /\b(the secret to|find out why|number \d+ will|you need to see)\b/i, 2, 'Uses a curiosity gap.'],
    ['Sensationalism', /\b(shocking|outrageous|mind[- ]blowing|jaw[- ]dropping|terrifying|horrifying)\b/i, 2, 'Uses emotionally charged wording.'],
    ['Sensationalism', /!{2,}|\?{2,}/, 1, 'Uses repeated punctuation for emphasis.'],
    ['Sensationalism', /\b[A-Z]{4,}\b.*\b[A-Z]{4,}\b/, 1, 'Uses multiple all-capital words for emphasis.'],
    ['Potentially misleading wording', /\b(guaranteed (?:results|cure|profits)|100% (?:effective|safe|guaranteed)|risk[- ]free (?:investment|profits)|miracle cure)\b/i, 3, 'Makes an absolute or extraordinary promise; verify supporting evidence.'],
    ['Urgency pressure', /\b(act now|last chance|only \d+ left|offer ends (?:today|soon)|limited time only)\b/i, 3, 'Pressures you to decide quickly; scarcity may be legitimate.']
  ];
  const groups = new Map();
  for (const [label, pattern, weight, reason] of rules) {
    if (!pattern.test(text)) continue;
    const group = groups.get(label) || { label, score: 0, reasons: [] };
    group.score += weight;
    group.reasons.push(reason);
    groups.set(label, group);
  }
  return { text, findings: [...groups.values()].filter((group) => group.score >= 3) };
}

if (typeof module !== 'undefined') module.exports = { classifyDarkPatterns };
