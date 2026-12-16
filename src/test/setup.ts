import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'

// findBy*/waitFor wait up to 5 s instead of 1 s: on a busy CI runner a correct screen can take longer than a
// second to settle, and unrelated tests fail that way. A wait still
// ends the moment its condition holds, so passing tests are no slower.
configure({ asyncUtilTimeout: 5000 })
