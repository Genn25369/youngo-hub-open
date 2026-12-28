import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push'

// web-push 4 has named exports only, and those cannot be replaced in tests.
// Everything that sends push goes through this one object instead.
export default { generateVAPIDKeys, sendNotification, setVapidDetails }
