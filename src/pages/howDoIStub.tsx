/**
 * A stand-in for the "How do I…?" link in the tests of the screens that place
 * it. The real link reads the signed-in
 * account, the account's saved switch and the toast host, which a screen's
 * own test does not mount. The stand-in draws nothing a person could see; it
 * only records which aid ids the screen asked for, so a test can read the
 * placement with `howDoIIds` (src/test/howDoIIds.ts):
 *
 *   vi.mock('../components/HowDoI', () => import('./howDoIStub'))
 *
 * The real component has its own tests (components/HowDoI.test.tsx), and the
 * Advanced settings test mounts it for real.
 */
export default function HowDoIStub({ ids }: { ids: string[] }) {
  return <span hidden data-how-do-i-ids={ids.join(',')} />
}
