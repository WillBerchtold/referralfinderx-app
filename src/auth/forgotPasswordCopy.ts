/** The self-service reset screen's words (ForgotPassword.tsx). Kept apart
 * from the component so the screen file only exports components. */

/** What the server says to every accepted request, found or not. Shown as
 * the confirmation whatever came back, so the screen can never read
 * differently for a real account. */
export const RESET_SENT = "If that account exists, we've emailed a reset link."

export const RESET_COPY = {
  lead: "Type your username or email. If your account has an email on file, we'll send a link to choose a new password.",
  noEmail: 'No email on your account? A Master at your clinic can reset your password for you.',
  expiry: 'The link works once and expires in 1 hour. Nothing there? Check spam, or ask a Master at your clinic.',
  unavailable: 'Reset by email is switched off right now. Ask a Master at your clinic to reset your password.',
  fallback: "That didn't go through. Try again in a moment.",
} as const
