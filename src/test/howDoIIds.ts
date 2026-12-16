/**
 * The aid ids each placed "How do I…?" asked for, in the order the screen drew
 * them, when the test mocked the link with `src/pages/howDoIStub.tsx`.
 */
export function howDoIIds(root: ParentNode = document): string[][] {
  return [...root.querySelectorAll<HTMLElement>('[data-how-do-i-ids]')].map((el) =>
    (el.dataset.howDoIIds ?? '').split(',').filter(Boolean),
  )
}
