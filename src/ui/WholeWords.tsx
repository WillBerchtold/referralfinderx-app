import { Fragment } from 'react'

/** A name drawn word by word, so `fitWholeWords` can cut it between words.
 *  Reads as the plain text (the spaces are real). */
export default function WholeWords({ text }: { text: string }) {
  const words = text.split(/\s+/).filter(Boolean)
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={`${i}-${w}`}>
          {i > 0 ? ' ' : null}
          <span data-w="">{w}</span>
        </Fragment>
      ))}
    </>
  )
}
