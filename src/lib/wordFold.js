// A token with no letter at all is an annotation sign (waqf marks U+06D6-06DC, the hizb sign U+06DE,
// the sajdah sign U+06E9, ...) that the Uthmani text puts between spaces; quran.com does not count it as a word.
const HAS_LETTER = /\p{L}/u

/**
 * Split a verse on whitespace and attach every letterless sign token to a word:
 * to the preceding word, or - at the start of the verse (۞) - to the following word.
 * Tokens keep the original separator between them (text_qpc_hafs puts an NBSP after ۞), so words.join(' ')
 * reproduces the input text whenever the separators BETWEEN words are plain spaces (true for both stored fields).
 */
export function foldMarks(arabic = '') {
  const words = []
  let lead = ''
  const parts = arabic.split(/(\s+)/) // token, separator, token, ... (separators captured)
  for (let i = 0; i < parts.length; i += 2) {
    const token = parts[i]
    if (!token) continue
    const sep = i > 0 ? parts[i - 1] : ' '
    if (HAS_LETTER.test(token)) {
      words.push(lead ? `${lead}${sep}${token}` : token)
      lead = ''
    } else if (words.length) words[words.length - 1] += `${sep}${token}`
    else lead = lead ? `${lead}${sep}${token}` : token
  }
  if (lead) words.push(lead) // a verse made only of signs: keep it rather than lose it
  return words
}
