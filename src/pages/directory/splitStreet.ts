/** "212 Lindenmoor Avenue" and "Second Floor, Menomonee Falls, WI 53051" from
 *  one address line: the street as a title, the rest as its muted line (an
 *  unnamed place's name in the group, place and panel records). */
export function splitStreet(address: string): { street: string; rest: string } {
  const text = address.trim()
  const cut = text.indexOf(',')
  if (cut < 0) return { street: text, rest: '' }
  return { street: text.slice(0, cut).trim(), rest: text.slice(cut + 1).trim() }
}
