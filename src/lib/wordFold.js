// A token with no letter at all is an annotation sign (waqf marks U+06D6-06DC, the hizb sign U+06DE,
// the sajdah sign U+06E9, ...) that the Uthmani text puts between spaces; quran.com does not count it as a word.
const HAS_LETTER = /\p{L}/u

/**
 * Split an Uthmani verse on whitespace and attach every letterless sign token to a word:
 * to the preceding word, or - at the start of the verse (۞) - to the following word.
 * Tokens are re-joined with a single space, so words.join(' ') reproduces the input text.
 */
export function foldMarks(arabic = '') {
  const words = []
  let lead = ''
  for (const token of arabic.split(/\s+/).filter(Boolean)) {
    if (HAS_LETTER.test(token)) {
      words.push(lead ? `${lead} ${token}` : token)
      lead = ''
    } else if (words.length) words[words.length - 1] += ` ${token}`
    else lead = lead ? `${lead} ${token}` : token
  }
  if (lead) words.push(lead) // a verse made only of signs: keep it rather than lose it
  return words
}
