(() => {
const { classifyDarkPatterns } = typeof module !== 'undefined' ? require('../dark-pattern-model') : {classifyDarkPatterns: globalThis.classifyDarkPatterns};
const categoryDefinitions = {
  potential_misinformation: 'A specific, checkable factual assertion with a concrete reason to seek verification, such as an absolute cure guarantee, an unsupported causal leap, or internally contradictory facts. Quote the claim and explain the specific concern. This is an unverified candidate, never a verdict that the claim is false. Opinion, satire, questions, ordinary reporting, and disagreement alone are insufficient. No external sources are available; never invent citations or claim fact-checking occurred. Always needs_more_context=true.',
  privacy_manipulation: 'Confusing or coercive wording about optional tracking, marketing, or data sharing; for unequal consent buttons use unequal_choice_presentation, and for checked optional consent use preselected_consent. Reference the actual consent wording or controls. Ordinary clear consent requests are not findings. Always needs_more_context=true.',
  subscription_trap: 'Explicit trial-to-paid conversion or automatic renewal paired with ambiguous charges, timing, or cancellation wording. Quote the problematic wording and any related offer in the same group. Clear subscription disclosures alone are not findings. Do not infer cancellation difficulty or initial checkbox state from a snapshot. Always needs_more_context=true.',
  confirmshaming: 'Judgmental wording on a choice control pressures acceptance.',
  preselected_paid_extra: 'An optional item with an explicit price is checked before interaction. Reference the input.',
  unequal_choice_presentation: 'Substantially unequal visual prominence of acceptance/refusal for the same decision. Reference both controls.',
  urgency_cue: 'Explicit time pressure, deadlines, or countdowns. Never claim the deadline is fake from one capture.',
  obscured_recurring_terms: 'Visible recurring billing terms obscured relative to an offer in the same section. Reference the terms and offer. A subscription alone is not evidence.',
  clickbait: 'A headline or link withholds key information or promises a surprising reveal to induce a click. Ordinary interesting headlines are not sufficient.',
  sensationalism: 'Exaggerated emotionally charged language used to provoke a reaction. This is a language cue, not proof of misinformation.',
  extraordinary_claim: 'Absolute or extraordinary guarantees about health, safety, or financial results. Flag for verification; do not assert falsity.',
  scarcity_cue: 'Explicit limited stock or availability used to pressure action. Do not assert the scarcity is fabricated.',
  social_proof_pressure: 'Explicit purchase, viewing, or signup activity used to pressure a decision. Ordinary reviews or popularity counts alone are insufficient.',
  preselected_consent: 'A checked optional marketing, tracking, or data-sharing consent checkbox. Reference the input and its label; checked state alone is insufficient.'
};
const categories = Object.keys(categoryDefinitions);
const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
const textOf = element => normalize(element.text || element.label);
const control = element => ['button', 'a', 'input', 'select'].includes(element.tag);
const consent = element => /\b(marketing|promotional|newsletter|personalized ads|personalised ads|share my data|tracking|advertising)\b/i.test(textOf(element));
const paid = element => /(?:[$€£]\s*\d|\d[\d.,]*\s*(?:USD|EUR|GBP)\b)/i.test(textOf(element));

function choicePair(elements) {
  if (elements.length !== 2 || !elements.every(control)) return false;
  const yes = /\b(accept|allow|agree|enable|yes)\b/i;
  const no = /\b(reject|decline|deny|disable|no thanks)\b/i;
  return elements.some(e => yes.test(textOf(e))) && elements.some(e => no.test(textOf(e)));
}

function validateFinding(finding, elements) {
  const errors = [];
  if (!finding || !categories.includes(finding.category)) return ['Unknown category'];
  const map = new Map(elements.map(e => [e.element_id, e]));
  const ids = finding.element_ids;
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length || ids.some(id => !map.has(id))) return ['Invalid element references'];
  const referenced = ids.map(id => map.get(id));
  if (!Array.isArray(finding.quotes) || !finding.quotes.length) errors.push('Missing exact quotes');
  else {
    for (const quote of finding.quotes) {
      if (!quote || typeof quote !== 'object') { errors.push('Invalid quote'); continue; }
      const element = map.get(quote.element_id);
      if (!ids.includes(quote.element_id) || !element || !normalize(quote.text)
        || !textOf(element).includes(normalize(quote.text))) errors.push('Quote does not match its referenced element');
    }
    if (ids.some(id => !finding.quotes.some(q => q && q.element_id === id))) errors.push('Each reference needs a matching quote');
  }
  if (typeof finding.explanation !== 'string' || !finding.explanation.trim()) errors.push('Missing explanation');
  if (typeof finding.needs_more_context !== 'boolean') errors.push('Missing context flag');
  if (finding.category === 'confirmshaming' && !referenced.every(control)) errors.push('Confirmshaming must reference the choice control');
  if (finding.category === 'preselected_paid_extra'
    && !referenced.some(e => e.tag === 'input' && e.type === 'checkbox' && e.checked === true && paid(e))) errors.push('No checked paid input supports the claim');
  if (finding.category === 'preselected_consent'
    && !referenced.some(e => e.tag === 'input' && e.type === 'checkbox' && e.checked === true && consent(e))) errors.push('No checked consent input supports the claim');
  if (['potential_misinformation', 'privacy_manipulation', 'subscription_trap', 'extraordinary_claim', 'scarcity_cue', 'social_proof_pressure', 'urgency_cue', 'sensationalism', 'clickbait'].includes(finding.category)
    && finding.needs_more_context !== true) errors.push('Language cues require contextual review');
  if (finding.category === 'obscured_recurring_terms'
    && (referenced.length < 2 || !referenced.every(e => e.group_id && e.group_id === referenced[0].group_id))) errors.push('Recurring terms and offer must be referenced in the same group');
  if (finding.category === 'unequal_choice_presentation') {
    if (!choicePair(referenced)) errors.push('References must be an acceptance/refusal pair');
    if (!referenced[0].group_id || !referenced.every(e => e.group_id === referenced[0].group_id)) errors.push('Choices must belong to the same captured group');
  }
  return [...new Set(errors)];
}

function ruleCandidates(elements) {
  const findings = [];
  const quote = e => ({ element_id: e.element_id, text: textOf(e) });
  for (const e of elements) {
    if (e.tag === 'input' && e.type === 'checkbox' && e.checked === true && paid(e)) findings.push({
      category: 'preselected_paid_extra', element_ids: [e.element_id], quotes: [quote(e)],
      explanation: 'An optional item with a stated price is checked in the captured state. Verify that this is the initial state before concluding it was preselected.',
      needs_more_context: !e.initial_capture, source: 'rule'
    });
  }
  const languageLabels = { Clickbait: 'clickbait', Sensationalism: 'sensationalism', 'Potentially misleading wording': 'extraordinary_claim', 'Urgency pressure': 'urgency_cue' };
  for (const e of elements) {
    const add = (category, explanation) => findings.push({category, element_ids:[e.element_id], quotes:[quote(e)], explanation, needs_more_context:true, source:'rule'});
    const text = textOf(e);
    for (const match of classifyDarkPatterns(text).findings) {
      const category = languageLabels[match.label];
      if (category) add(category, match.reasons.join(' ') + ' This wording is a review cue; context and factual accuracy have not been verified.');
    }
    if (/\b(only \d+ (?:left|remaining|available)|almost sold out|while (?:supplies|stocks) last|last \d+ (?:items|tickets|rooms))\b/i.test(text)) add('scarcity_cue','The text explicitly emphasizes limited availability. This capture does not verify whether the scarcity is real.');
    if (/\b(?:\d+ people (?:are )?(?:viewing|buying|watching)|\d+ (?:purchases|signups|bookings) in (?:the )?(?:last|past) \d+)\b/i.test(text)) add('social_proof_pressure','Recent or current activity by other users is emphasized as a decision cue. The activity and its effect require review.');
    if (e.tag === 'input' && e.type === 'checkbox' && e.checked === true && consent(e)) add('preselected_consent','An optional consent-related checkbox is checked in the captured state. Verify consent context and whether the user previously selected it.');
  }
  const controls = elements.filter(control);
  for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
    const pair = [controls[i], controls[j]];
    if (!choicePair(pair) || !pair[0].group_id || pair[0].group_id !== pair[1].group_id) continue;
    const [a, b] = pair;
    const fontRatio = Math.max(parseFloat(a.style.font_size), parseFloat(b.style.font_size)) / Math.min(parseFloat(a.style.font_size), parseFloat(b.style.font_size));
    const areaA = a.bounds.width * a.bounds.height, areaB = b.bounds.width * b.bounds.height;
    const areaRatio = Math.max(areaA, areaB) / Math.min(areaA, areaB);
    if (fontRatio < 1.3 || areaRatio < 2 || a.style.background_color === b.style.background_color) continue;
    findings.push({ category: 'unequal_choice_presentation', element_ids: pair.map(e => e.element_id), quotes: pair.map(quote),
      explanation: `Acceptance and refusal controls in the same section differ in font size, background, and area (area ratio ${areaRatio.toFixed(1)}). This is a review cue; grouping does not prove that both controls govern the same decision.`,
      needs_more_context: true, source: 'rule', measurements: { font_ratio: fontRatio, area_ratio: areaRatio }
    });
  }
  return findings;
}
function categoryTitle(category) {
  return ({potential_misinformation:'Claim needs verification', privacy_manipulation:'Privacy manipulation',
    preselected_consent:'Privacy manipulation · Checked consent', subscription_trap:'Subscription trap',
    obscured_recurring_terms:'Subscription trap · Billing terms', preselected_paid_extra:'Preselected paid extra',
    unequal_choice_presentation:'Visual interference', urgency_cue:'Urgency pressure', scarcity_cue:'Scarcity pressure'})[category]
    || category.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
}
const api = { categoryTitle, categories, categoryDefinitions, validateFinding, ruleCandidates };
if (typeof module !== 'undefined') module.exports = api;
else globalThis.ShieldPatternEvidence = api;
})();
