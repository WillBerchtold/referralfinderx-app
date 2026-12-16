/** An office picked as "Another site of…": what the chip says, and the id that goes in the request. */
export interface PickedOffice {
  id: number
  name: string
  town: string
}

/** The one line that names a picked office, as the chip and the review list print it. */
export const pickedText = (o: PickedOffice) => (o.town ? `${o.name} · ${o.town}` : o.name)
