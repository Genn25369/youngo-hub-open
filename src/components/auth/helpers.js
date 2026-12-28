import { NATIONALITIES } from '../../../shared/nationalities.js'
import {
  GENDERS,
  MINORITY_OPTIONS,
  REGIONS,
} from '../../../shared/registration.js'

export const asOptions = (values) =>
  values.map((value) => ({ value, label: value }))

// Keep the territories supported by libphonenumber-js without loading phone
// parsing metadata before someone opens the signup form.
const COUNTRY_CODES = `
  AC AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB
  BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ
  CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY
  CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM
  FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU
  GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE
  JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI
  LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN
  MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI
  NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PR PS PT
  PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK
  SL SM SN SO SR SS ST SV SX SY SZ TA TC TD TG TH TJ TK
  TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG
  VI VN VU WF WS XK YE YT ZA ZM ZW
`
  .trim()
  .split(/\s+/)

export const REGION_OPTIONS = asOptions(REGIONS)
export const NATIONALITY_OPTIONS = asOptions(NATIONALITIES)
export const COUNTRY_OPTIONS = asOptions(countryNames())
export const GENDER_OPTIONS = asOptions(GENDERS)
export const MINORITY_SELECT_OPTIONS = asOptions(MINORITY_OPTIONS)

let phoneSupportPromise

function countryNames() {
  if (typeof Intl.DisplayNames !== 'function') return COUNTRY_CODES
  const names = new Intl.DisplayNames(['en'], { type: 'region' })
  return COUNTRY_CODES.map((code) => names.of(code) || code).sort((a, b) =>
    a.localeCompare(b),
  )
}

export function loadPhoneSupport() {
  // Retry if a prior dynamic import failed (e.g. broken Vite HMR), otherwise
  // submit stays on "Submitting…" forever waiting on a rejected/stale promise.
  phoneSupportPromise ||= import('../../lib/phone.js').catch((error) => {
    phoneSupportPromise = null
    throw error
  })
  return phoneSupportPromise
}

export function browserPhoneCountry() {
  if (typeof navigator === 'undefined') return ''
  try {
    const locale = navigator.languages?.[0] || navigator.language
    return new Intl.Locale(locale).maximize().region || ''
  } catch {
    return ''
  }
}

export const EMPTY_REGISTER = {
  email: '',
  password: '',
  passwordConfirm: '',
  entityType: 'individual',
  // individual
  ageBand: '',
  firstName: '',
  lastName: '',
  phone: '+ ',
  phoneCountry: '',
  gender: '',
  genderOther: '',
  dateOfBirth: '',
  minorityIdentity: '',
  minorityGroups: [],
  minorityOther: '',
  region: '',
  nationality: '',
  countryOfResidence: '',
  motivation: '',
  memberOfAccreditedNgo: '',
  guardianName: '',
  guardianEmail: '',
  guardianRelationship: '',
  guardianAuthority: false,
  guardianConsent: false,
  acceptCodeOfConduct: false,
  acceptDataProtection: false,
  acceptPrinciples: false,
  acceptCoiPolicy: false,
  privacyConsent: false,
  // organisation
  organizationName: '',
  isUnfcccAdmitted: '', // 'yes' | 'no'
  youthAffiliation: '', // primary | secondary | no
  orgCountry: '',
  orgOperateIn: '',
  orgWebsite: '',
  orgSocial: '',
  orgMission: '',
  dcpName: '',
  dcpEmail: '',
  dcpPhone: '+ ',
  dcpPhoneCountry: '',
  ycpName: '',
  ycpEmail: '',
  ycpPhone: '+ ',
  ycpPhoneCountry: '',
  acceptAllOrgPolicies: false,
  membershipTrack: 'network',
  bio: '',
}

export function initialRegistrationForm() {
  const country = browserPhoneCountry()
  return {
    ...EMPTY_REGISTER,
    phoneCountry: country,
    dcpPhoneCountry: country,
    ycpPhoneCountry: country,
  }
}

export function phoneInputValue(value) {
  return `+ ${String(value || '')
    .replaceAll('+', '')
    .trimStart()}`
}

export function fieldClass(err) {
  return err ? 'field hasError' : 'field'
}

export function checkClass(err) {
  return err ? 'authCheck hasError' : 'authCheck'
}

export function scrollToFirstError() {
  requestAnimationFrame(() => {
    const el = document.querySelector(
      '.formAlert, .field.hasError, .authCheck.hasError, .fieldError',
    )
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
}

export { ageFromDob } from '../../../shared/age.js'
