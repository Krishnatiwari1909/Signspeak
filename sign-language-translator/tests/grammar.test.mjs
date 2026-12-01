import test from 'node:test'
import assert from 'node:assert/strict'
import { englishToAslGloss, synthesizeLocalSentence } from '../src/lib/grammar.js'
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
