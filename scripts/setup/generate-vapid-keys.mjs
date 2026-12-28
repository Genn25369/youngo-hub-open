/**
 * Generate VAPID keys for Web Push
 * Run with: npm run setup:push
 */
import { generateVAPIDKeys } from 'web-push'

const keys = generateVAPIDKeys()

console.log('VAPID Keys Generated:')
console.log('=====================')
console.log('')
console.log('Public Key (add to .env as VAPID_PUBLIC_KEY):')
console.log(keys.publicKey)
console.log('')
console.log('Private Key (add to .env as VAPID_PRIVATE_KEY):')
console.log(keys.privateKey)
console.log('')
console.log('Subject (add to .env as VAPID_SUBJECT):')
console.log('mailto:admin@youngo-hub.org')
console.log('')
console.log('Add these to your Railway environment variables!')
