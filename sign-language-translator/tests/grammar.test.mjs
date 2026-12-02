import test from 'node:test'
import assert from 'node:assert/strict'
import { englishToAslGloss, synthesizeLocalSentence, translateSentenceWithAI } from '../src/lib/grammar.js'
import { buildAslDictionary } from '../src/lib/aslDictionary.js'

test('synthesizeLocalSentence handles empty or idle tokens', () => {
  assert.equal(synthesizeLocalSentence([]), '')
  assert.equal(synthesizeLocalSentence(['_IDLE', '_idle']), '')
})

test('synthesizeLocalSentence formats single signs cleanly', () => {
  assert.equal(synthesizeLocalSentence(['YES']), 'Yes.')
  assert.equal(synthesizeLocalSentence(['NO']), 'No.')
  assert.equal(synthesizeLocalSentence(['HELP']), 'Please help me.')
  assert.equal(synthesizeLocalSentence(['HELLO']), 'Hello!')
  assert.equal(synthesizeLocalSentence(['THANK_YOU']), 'Thank you!')
  assert.equal(synthesizeLocalSentence(['THANKYOU']), 'Thank you!')
  assert.equal(synthesizeLocalSentence(['BYE']), 'Goodbye!')
  assert.equal(synthesizeLocalSentence(['COMPUTER']), 'Computer.')
})

test('synthesizeLocalSentence handles Google GISLR 250 vocabulary', () => {
  assert.equal(synthesizeLocalSentence(['CAT', 'DRINK', 'MILK']), 'The cat drinks milk.')
  assert.equal(synthesizeLocalSentence(['WEUS', 'EAT', 'PIZZA']), 'We eat pizza.')
  assert.equal(synthesizeLocalSentence(['HESHEIT', 'LIKE', 'ICECREAM']), 'He/she likes ice cream.')
  assert.equal(synthesizeLocalSentence(['DOG', 'CHAIR']), 'The dog needs the chair.')
})

test('synthesizeLocalSentence deduplicates adjacent repetitions', () => {
  assert.equal(synthesizeLocalSentence(['HELP', 'HELP', 'COMPUTER']), 'Please help with the computer.')
})

test('synthesizeLocalSentence constructs conversational sentences', () => {
  assert.equal(synthesizeLocalSentence(['HELLO', 'NICE', 'MEET', 'YOU']), 'Hello, nice to meet you!')
  assert.equal(synthesizeLocalSentence(['I', 'WANT', 'WATER']), 'I want water.')
  assert.equal(synthesizeLocalSentence(['PLEASE', 'HELP', 'ME']), 'Please help me.')
})

test('synthesizeLocalSentence constructs subject-verb-object sentences', () => {
  const s = synthesizeLocalSentence(['MOTHER', 'LOVE', 'FAMILY'])
  assert.equal(s, 'Mother loves family.')
})

test('synthesizeLocalSentence constructs verb + object sentences', () => {
  assert.equal(synthesizeLocalSentence(['HELP', 'COMPUTER']), 'Please help with the computer.')
  assert.equal(synthesizeLocalSentence(['DRINK', 'WATER']), "Let's drink water.")
})

test('synthesizeLocalSentence handles question words', () => {
  const s = synthesizeLocalSentence(['WHAT', 'COMPUTER'])
  assert.equal(s, 'What about the computer?')
})

test('synthesizeLocalSentence prefixes affirmative and polite signs', () => {
  const s = synthesizeLocalSentence(['YES', 'BROTHER', 'HELP'])
  assert.match(s, /^Yes, /)
  const p = synthesizeLocalSentence(['PLEASE', 'HELP'])
  assert.equal(p, 'Please help me.')
})

test('synthesizeLocalSentence conjugates GISLR verbs, copulas, negation, and time cleanly without parentheses', () => {
  assert.equal(synthesizeLocalSentence(['I', 'HAPPY']), 'I am happy.')
  assert.equal(synthesizeLocalSentence(['DOG', 'HUNGRY']), 'The dog is hungry.')
  assert.equal(synthesizeLocalSentence(['I', 'SLEEP']), 'I sleep.')
  assert.equal(synthesizeLocalSentence(['CAT', 'SLEEP']), 'The cat sleeps.')
  assert.equal(synthesizeLocalSentence(['I', 'NOT', 'WANT', 'WATER']), 'I do not want water.')
  assert.equal(synthesizeLocalSentence(['I', 'CAN', 'HELP', 'YOU']), 'I can help you.')
  assert.equal(synthesizeLocalSentence(['YESTERDAY', 'I', 'GO', 'HOME']), 'I went home yesterday.')
  assert.equal(synthesizeLocalSentence(['HOW', 'YOU']), 'How are you?')
  assert.doesNotMatch(synthesizeLocalSentence(['I', 'WANT', 'HOT', 'PIZZA', 'TOMORROW']), /[()]/)
})

test('englishToAslGloss converts English text to ASL gloss order', () => {
  const res = englishToAslGloss('Are you going to school tomorrow?')
  assert.equal(res.gloss, 'TOMORROW + YOU + GOING + SCHOOL')
  const q = englishToAslGloss('Where is the water?')
  assert.equal(q.gloss, 'WATER + WHERE')
})

test('buildAslDictionary merges curated signs and active model vocabulary without _idle', () => {
  const dict = buildAslDictionary(['HELLO', 'WATER', 'ZEBRA', '_idle'], 'Google 250')
  assert.ok(dict.some((d) => d.label === 'HELLO'))
  assert.ok(dict.some((d) => d.label === 'ZEBRA'))
  assert.ok(!dict.some((d) => d.label === '_idle'))
})

test('translateSentenceWithAI uses gemini-3.5-flash-lite with minimal thinking and skips thought parts', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    return {
      ok: true,
      async json() {
        return {
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: 'internal reasoning' },
                  { text: '"I would like some water."' },
                ],
              },
            },
          ],
        }
      },
    }
  }

  try {
    let status = null
    const out = await translateSentenceWithAI(['I', 'WANT', 'WATER'], 'fake-key', {
      onStatus: (s) => { status = s },
    })
    assert.equal(out, 'I would like some water.')
    assert.equal(calls.length, 1)
    assert.match(calls[0].url, /models\/gemini-3\.5-flash-lite:generateContent/)
    assert.equal(calls[0].body.generationConfig.thinkingConfig.thinkingLevel, 'minimal')
    assert.equal(status?.ok, true)
    assert.equal(status?.model, 'gemini-3.5-flash-lite')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('translateSentenceWithAI fails over 3.5 -> 3.1 on 429, skips 1-word/cached calls, and falls back to offline rules', async () => {
  const originalFetch = globalThis.fetch
  const urls = []
  globalThis.fetch = async (url) => {
    urls.push(url)
    if (url.includes('gemini-3.5-flash-lite')) {
      return { ok: false, status: 429, async json() { return { error: { message: 'Rate limited' } } } }
    }
    return {
      ok: true,
      async json() {
        return { candidates: [{ content: { parts: [{ text: 'The cat is drinking milk.' }] } }] }
      },
    }
  }

  try {
    // 1-word signs stay 100% local (0 API requests)
    const single = await translateSentenceWithAI(['HELLO'], 'fake-key')
    assert.equal(single, 'Hello!')
    assert.equal(urls.length, 0)

    // First multi-word sentence: 3.5 hits 429 -> fails over to 3.1 Flash-Lite
    const out = await translateSentenceWithAI(['CAT', 'DRINK', 'MILK'], 'fake-key')
    assert.equal(out, 'The cat is drinking milk.')
    assert.equal(urls.length, 2)
    assert.match(urls[0], /gemini-3\.5-flash-lite/)
    assert.match(urls[1], /gemini-3\.1-flash-lite/)

    // Repeated sentence uses cache (0 API requests)
    const cached = await translateSentenceWithAI(['CAT', 'DRINK', 'MILK'], 'fake-key')
    assert.equal(cached, 'The cat is drinking milk.')
    assert.equal(urls.length, 2)

    // Second new sentence while 3.5 is on 429 cooldown goes directly to 3.1 (no wasted 3.5 retry)
    await translateSentenceWithAI(['I', 'DRINK', 'MILK'], 'fake-key')
    assert.equal(urls.length, 3)
    assert.match(urls[2], /gemini-3\.1-flash-lite/)

    // Invalid key falls back to local rules cleanly
    const deniedUrls = []
    globalThis.fetch = async (url) => {
      deniedUrls.push(url)
      return { ok: false, status: 403, async json() { return { error: { message: 'API key invalid' } } } }
    }
    let errStatus = null
    const local = await translateSentenceWithAI(['CAT', 'DRINK', 'MILK'], 'bad-key', {
      onStatus: (s) => { errStatus = s },
    })
    assert.equal(local, 'The cat drinks milk.')
    assert.equal(deniedUrls.length, 1) // Does not retry fallback models on invalid API key
    assert.equal(errStatus?.ok, false)
    assert.match(errStatus?.message || '', /403/)
  } finally {
    globalThis.fetch = originalFetch
  }
})
