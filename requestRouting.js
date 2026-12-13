const router = require('./router');
const { customerHistory } = require('./caseContext');

function isContinuation(question) {
  const text = String(question || '').trim();
  return router.looksLikeSupportNudge(text) || router.isFailedSupportFollowup(text) ||
    /^(?:(?:yes|no|again)\s*[,.!]?|(?:the\s+)?same\s+(?:thing|problem|issue)\s*[.!?]?)$/i.test(text) ||
    /^(?:it|this|that)\s+(?:still|happens?|happened|does(?:n['’]?t)?|is(?:n['’]?t)?|was(?:n['’]?t)?|did(?:n['’]?t)?|won['’]?t|has(?:n['’]?t)?|worked|works|failed)\b/i.test(text) ||
    /^(?:any|an?)\s+updates?\b/i.test(text) ||
    /^(?:does|did|will|would|can|could)\s+(?:it|this|that|they|those)\b/i.test(text) ||
    /^\d+(?:\.\d+){1,3}\s*[.!]?$/u.test(text);
}

// Only complete past-tense updates qualify. A new question, problem, payment
// dispute or other clause remains an active topic, even in a status follow-up.
function isSubscriptionUpdate(subject) {
  const statement = subject.trim().replace(/[.!]+$/, '')
    .replace(/\s+(?:today|yesterday|recently|while waiting)$/i, '')
    .replace(/\s+(?:after|because|since)\s+(?:(?:my|our|the)\s+)?(?:\w+\s+){1,3}(?:expired|ended|ran out)$/i, '');
  return /^(?:i|we)(?:['’]ve|\s+have)?\s+(?:(?:already|just|recently)\s+)?(?:bought|purchased|renewed|activated|saw|noticed|seen)\s+(?:(?:a|an|the|my|our|monthly|annual|yearly|paid)\s+){0,3}subscription(?:\s+(?:offer|plan))?$/i.test(statement);
}

function routeForRequest(question, { history = [], title = '', currentRoute } = {}) {
  const current = currentRoute || router.classify(question);
  if (current.lane !== 'unknown' || !isContinuation(question)) return current;
  // Recover only an elliptical subject, newest owned statement first. Never
  // classify a bag of all prior topics or let a stale title beat a correction.
  const earlier = customerHistory(history).filter(entry => entry.author === 'customer' || entry.role === 'customer');
  const subjects = [...earlier].reverse().map(entry => entry.content);
  const status = router.looksLikeSupportNudge(question) || /^(?:any|an?)\s+updates?\b/i.test(question);
  let fallback;
  for (const subject of subjects) {
    const context = router.classify(subject);
    if (context.lane === 'unknown') continue;
    if (status && context.lane === 'money' && isSubscriptionUpdate(subject)) {
      fallback ??= context;
      continue;
    }
    // A status request can still concern an earlier escalated issue. Retain
    // the commercial fallback if nothing else needs follow-up.
    if (!fallback || context.escalate) fallback = context;
    break;
  }
  if (!fallback && title) fallback = router.classify(title);
  if (!fallback || fallback.lane === 'unknown') return current;
  return { ...fallback, wantHuman: Boolean(current.wantHuman),
    escalate: Boolean(fallback.escalate || current.escalate) };
}

module.exports = { routeForRequest };
