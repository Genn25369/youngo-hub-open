import { appOrigin } from './config.js'
import {
  deliveryFailure,
  emailConfigured,
  sendTemplatedEmail,
} from './notifications/transport.js'
import { createEmailVerificationToken } from './notifications/verification.js'

/** Email a fresh confirmation link. Throws if the provider refuses it. */
export async function sendVerificationEmail(account) {
  const created = await createEmailVerificationToken(account.id)
  const actionUrl = `${appOrigin()}/api/notifications/verify-email?token=${encodeURIComponent(created.rawToken)}`
  await sendTemplatedEmail({
    to: account.email,
    templateKey: 'verify-email',
    data: { actionUrl, actionLabel: 'Verify email address' },
  })
  console.log(
    JSON.stringify({
      event: 'email_verification_sent',
      accountId: account.id,
    }),
  )
}

/**
 * Ask a new member to confirm their address. Email alerts reach confirmed
 * addresses only. Never fails a sign-up: the member can ask again in Profile.
 */
export async function sendSignupVerification(account, env = process.env) {
  if (!account?.email || account.emailVerifiedAt || !emailConfigured(env))
    return false
  try {
    await sendVerificationEmail(account)
    return true
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: 'signup_verification_email_failed',
        accountId: account.id,
        code: deliveryFailure(error).code,
      }),
    )
    return false
  }
}
