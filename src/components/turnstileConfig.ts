const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

export const CAPTCHA_ENABLED = Boolean(SITE_KEY)

export default SITE_KEY
