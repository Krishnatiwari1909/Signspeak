/**
 * ASL Learning & Practice Guide built around the trained models' vocabularies
 * (Conversational 100 Bi-GRU + Google 250 GISLR).
 */
export const CURATED_ASL_SIGNS = [
  // Greetings & Politeness
  { label: 'HELLO', category: 'greeting', models: 'Both', description: 'Flat hand raised to forehead/temple and saluted cleanly outward.' },
  { label: 'THANK_YOU', category: 'greeting', models: 'Conv 100 (thankyou in GISLR)', description: 'Fingertips touch chin and move forward smoothly toward listener.' },
  { label: 'PLEASE', category: 'greeting', models: 'Both', description: 'Open flat palm rubs gently in a circle over your chest.' },
  { label: 'SORRY', category: 'greeting', models: 'Conv 100', description: 'Closed A-fist circles gently over the center of your chest.' },
  { label: 'YES', category: 'greeting', models: 'Both', description: 'Closed S-fist nods forward up and down like a nodding head.' },
  { label: 'NO', category: 'greeting', models: 'Both', description: 'Index and middle fingers snap shut repeatedly against thumb.' },
  { label: 'BYE', category: 'greeting', models: 'GISLR 250', description: 'Open hand raised at shoulder height and waved side to side.' },

  // Pronouns & People
  { label: 'I', category: 'person', models: 'Conv 100', description: 'Index finger points cleanly toward center of your chest.' },
  { label: 'YOU', category: 'person', models: 'Conv 100', description: 'Index finger points straight forward toward the listener.' },
  { label: 'WEUS', category: 'person', models: 'GISLR 250 (WE in Conv)', description: 'Index finger arcs from one shoulder across to the other.' },
  { label: 'MOTHER', category: 'person', models: 'Conv 100 (mom in GISLR)', description: 'Spread 5-hand taps thumb softly against the chin.' },
  { label: 'FATHER', category: 'person', models: 'Conv 100 (dad in GISLR)', description: 'Spread 5-hand taps thumb softly against the forehead.' },
  { label: 'BROTHER', category: 'person', models: 'Both', description: 'Forehead salute drops into two index fingers resting side by side.' },
  { label: 'FAMILY', category: 'person', models: 'Conv 100', description: 'Both F-hands start touching and circle outward to meet again.' },
  { label: 'FRIEND', category: 'person', models: 'Conv 100', description: 'Both hooked index fingers lock together, flip, and interlock again.' },
  { label: 'BOY', category: 'person', models: 'Both', description: 'Pinching hand opens and closes near the brim of forehead.' },
  { label: 'GIRL', category: 'person', models: 'Both', description: 'Thumb tip brushes downward smoothly along the jawline toward chin.' },

  // Verbs
  { label: 'WANT', category: 'verb', models: 'Conv 100', description: 'Both curved open palms pull smoothly back toward chest.' },
  { label: 'NEED', category: 'verb', models: 'Conv 100', description: 'Hooked X-index finger bends downward sharply twice.' },
  { label: 'LIKE', category: 'verb', models: 'Both', description: 'Thumb and middle finger pull forward away from chest.' },
  { label: 'LOVE', category: 'verb', models: 'Conv 100', description: 'Both fists cross over the heart/chest.' },
  { label: 'HELP', category: 'verb', models: 'Conv 100', description: 'Thumbs-up fist resting on flat palm lifts upward together.' },
  { label: 'DRINK', category: 'verb', models: 'Both', description: 'C-shaped hand tilts smoothly toward mouth as if tipping a cup.' },
  { label: 'EAT', category: 'verb', models: 'Conv 100', description: 'Pinched fingertips tap cleanly toward mouth.' },
  { label: 'GO', category: 'verb', models: 'Both', description: 'Both index fingers point up and roll forward together.' },
  { label: 'WORK', category: 'verb', models: 'Conv 100', description: 'Dominant S-fist taps twice onto the back of base S-fist.' },
  { label: 'WAIT', category: 'verb', models: 'Both', description: 'Spread 5-hands wiggle fingers softly facing up near chest.' },
  { label: 'READ', category: 'verb', models: 'Both', description: 'Two-finger V scans downward over open flat palm.' },
  { label: 'SLEEP', category: 'verb', models: 'GISLR 250', description: 'Open hand draws down in front of face, closing into pinched fingers.' },
  { label: 'MEET', category: 'verb', models: 'Conv 100', description: 'Both upright index fingers move horizontally together until knuckles meet.' },

  // Food, Animals & Objects
  { label: 'WATER', category: 'food_thing', models: 'Both', description: 'W-hand (three middle fingers up) taps index side lightly on chin.' },
  { label: 'MILK', category: 'food_thing', models: 'GISLR 250', description: 'Fist opens and squeezes shut twice cleanly.' },
  { label: 'FOOD', category: 'food_thing', models: 'Both', description: 'Flat O/pinched hand taps mouth area.' },
  { label: 'APPLE', category: 'food_thing', models: 'Both', description: 'Bent knuckle twists cleanly against the cheek.' },
  { label: 'PIZZA', category: 'food_thing', models: 'Both', description: 'Bent V/P hand draws a Z in air or slice motion near chest.' },
  { label: 'BOOK', category: 'food_thing', models: 'Both', description: 'Flat palms press together then hinge open like a book.' },
  { label: 'HOME', category: 'food_thing', models: 'Both', description: 'Pinched hand touches cheek near mouth then moves to side cheek.' },
  { label: 'SCHOOL', category: 'food_thing', models: 'Conv 100', description: 'Open palms clap neatly together twice.' },
  { label: 'COMPUTER', category: 'food_thing', models: 'Conv 100', description: 'C-hand arcs forward along top of horizontal arm or forehead.' },
  { label: 'CAT', category: 'food_thing', models: 'GISLR 250', description: 'F-handstrokes outward from cheek like a cat whisker.' },
  { label: 'DOG', category: 'food_thing', models: 'GISLR 250', description: 'Hand pats thigh/hip or snaps fingers smoothly.' },

  // Descriptions & Questions / Time
  { label: 'GOOD', category: 'description', models: 'Conv 100', description: 'Flat hand touches chin then descends cleanly onto open palm.' },
  { label: 'BAD', category: 'description', models: 'Both', description: 'Flat hand touches chin then flips palm-downward outward.' },
  { label: 'HAPPY', category: 'description', models: 'Both', description: 'Open flat palm brushes upward twice over chest.' },
  { label: 'FINE', category: 'description', models: 'Both', description: 'Spread 5-hand thumb taps center of chest clearly.' },
  { label: 'COLD', category: 'description', models: 'Conv 100', description: 'Both closed fists shake/shiver at chest height.' },
  { label: 'TALL', category: 'description', models: 'Conv 100', description: 'Index finger slides upward along flat vertical palm.' },
  { label: 'WHAT', category: 'time_question', models: 'Conv 100', description: 'Both open palms face up and shake gently side to side.' },
  { label: 'WHERE', category: 'time_question', models: 'Both', description: 'Upright index finger waves gently left and right.' },
  { label: 'WHO', category: 'time_question', models: 'Both', description: 'Thumb rests on chin while index finger wiggles.' },
  { label: 'WHY', category: 'time_question', models: 'Both', description: 'Fingertips touch forehead then pull out into Y-hand.' },
  { label: 'HOW', category: 'time_question', models: 'Conv 100', description: 'Curved palms backs touch together then roll upward open.' },
  { label: 'TODAY', category: 'time_question', models: 'Conv 100', description: 'Both Y-hands drop straight down smoothly in front of body.' },
  { label: 'TOMORROW', category: 'time_question', models: 'Both', description: 'A-fist thumb starts at cheek and arcs forward.' },
  { label: 'YESTERDAY', category: 'time_question', models: 'Both', description: 'A-fist thumb touches cheek then arcs backward toward ear.' },
]

/**
 * Merges curated ASL entries (with signing tips) and the full active model's
 * trained labels so every trained word is searchable & testable in LearningView.
 */
export function buildAslDictionary(activeLabels = [], modelName = 'Active Model') {
  const map = new Map()
  for (const item of CURATED_ASL_SIGNS) {
    map.set(item.label.toUpperCase(), {
      ...item,
      normalized: item.label.toUpperCase(),
    })
  }

  for (const raw of activeLabels) {
    if (!raw || raw === '_idle') continue
    const key = raw.toUpperCase()
    if (!map.has(key)) {
      map.set(key, {
        label: raw,
        normalized: key,
        category: 'trained',
        models: modelName,
        description: `Trained sign "${raw.replaceAll('_', ' ')}" in ${modelName}. Sign within chest-to-face space.`,
      })
    }
  }

  return Array.from(map.values())
}
