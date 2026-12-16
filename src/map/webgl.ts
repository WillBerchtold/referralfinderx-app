/**
 * Whether this browser can give the map a WebGL context. Asked once, before
 * any map code is fetched: without it the map area is one plain line. A throw
 * (a blocked or lost context) reads as no. The probe's context is given back
 * at once (`WEBGL_lose_context`), so it never holds one of the browser's few
 * WebGL contexts beside the map's own.
 */
let answer: boolean | undefined

export function webglSupported(): boolean {
  if (answer !== undefined) return answer
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    answer = Boolean(gl)
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    answer = false
  }
  return answer
}

/** Tests only: ask again on the next call. */
export function resetWebglForTests(): void {
  answer = undefined
}
