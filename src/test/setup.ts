import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'

// findBy*/waitFor wait up to 5 s instead of 1 s: on a busy CI runner a correct screen can take longer than a
// second to settle, and unrelated tests fail that way. A wait still
// ends the moment its condition holds, so passing tests are no slower.
configure({ asyncUtilTimeout: 5000 })

// jsdom answers matchMedia as a window of 1024 by 768. The tests start from a page that has no matchMedia, where
// every query reads false (lib/useMediaQuery.ts), and a test about one width gives its own answers.
// (The build scripts' tests run without a window.)
if (typeof window !== 'undefined') Reflect.deleteProperty(window, 'matchMedia')
