import mjml2html from 'mjml'
import { emailHtmlForMjml } from '../../../shared/emailHtml.js'
import { publishedLinks } from '../../../src/content/connect.js'

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function singleLine(value, max = 160) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, max)
}

function safeUrl(value) {
  const text = String(value || '').trim()
  if (!text) return null
  try {
    const url = new URL(text)
    if (!['https:', 'http:'].includes(url.protocol)) return null
    return escapeHtml(url.toString())
  } catch {
    return null
  }
}

function paragraphs(value) {
  return String(value || '')
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map(
      (item) =>
        `<mj-text font-size="16px" line-height="1.6" color="#24342d">${escapeHtml(item).replaceAll('\n', '<br />')}</mj-text>`,
    )
    .join('\n')
}

function templateContent(templateKey, data) {
  const actionUrl = safeUrl(data.actionUrl)
  const actionLabel = escapeHtml(
    singleLine(data.actionLabel || 'Open YOUNGO Hub', 80),
  )
  const action = actionUrl
    ? `<mj-button href="${actionUrl}" background-color="#087f5b" color="#ffffff" border-radius="8px" font-weight="700">${actionLabel}</mj-button>`
    : ''

  if (templateKey === 'password-reset') {
    return {
      subject: 'Reset your YOUNGO Hub password',
      eyebrow: 'Account security',
      title: 'Reset your password',
      body: paragraphs(
        'A password reset was requested for your YOUNGO Hub account. Use the button below within one hour.\n\nIf you did not request this, you can ignore this email.',
      ),
      action,
      text: `A password reset was requested for your YOUNGO Hub account. Use this link within one hour:\n\n${data.actionUrl}\n\nIf you did not request this, you can ignore this email.`,
    }
  }

  if (templateKey === 'verify-email') {
    return {
      subject: 'Verify your email for YOUNGO Hub updates',
      eyebrow: 'Email preferences',
      title: 'Verify your email address',
      body: paragraphs(
        'Confirm that this address belongs to you before enabling optional YOUNGO Hub email. The link expires after 24 hours.\n\nNo digest, deadline alert, or announcement will be sent until you enable it in your Profile.',
      ),
      action,
      text: `Verify your email address for YOUNGO Hub updates:\n\n${data.actionUrl}\n\nThe link expires after 24 hours. Optional email remains off until you enable it in your Profile.`,
    }
  }

  if (templateKey === 'invitation') {
    return {
      subject: 'You have been invited to YOUNGO Hub',
      eyebrow: 'Organisation invitation',
      title: 'Join an organisation team in YOUNGO Hub',
      body: paragraphs(
        `You have been invited to join an organisation team with the ${String(data.seatRole || 'representative')} role. Sign in with this same email address before accepting.\n\nThe invitation link expires after seven days and can be used once.`,
      ),
      action,
      text: `You have been invited to join an organisation team in YOUNGO Hub with the ${String(data.seatRole || 'representative')} role. Sign in with this same email address, then open this link within seven days:\n\n${data.actionUrl}`,
    }
  }

  if (templateKey === 'membership-activated') {
    const firstName = singleLine(data.firstName || 'there', 40)
    const social = publishedLinks()
    const socialHtml = social
      .map(
        (link) =>
          `<a href="${escapeHtml(link.url)}" style="color:#087f5b;font-weight:700;text-decoration:none">${escapeHtml(link.label)}</a>`,
      )
      .join(' &nbsp;·&nbsp; ')
    const socialText = social
      .map((link) => `${link.label}: ${link.url}`)
      .join('\n')
    return {
      subject: 'Welcome — your YOUNGO membership is active',
      eyebrow: 'YOUNGO membership',
      title: `${firstName}, you are in`,
      body: `${paragraphs(
        `The Membership Team has activated your YOUNGO Hub membership.\n\nYOUNGO is the children and youth constituency to the UN climate process. The Hub is where members find working groups, calls, and the work happening now.\n\nA good next step is to open the Hub, join a working group, and add a photo on your profile.`,
      )}
            ${
              socialHtml
                ? `<mj-text font-size="13px" line-height="1.6" color="#65736d" padding-top="8px">Stay in touch<br />${socialHtml}</mj-text>`
                : ''
            }`,
      action,
      text: `${firstName}, you are in.\n\nThe Membership Team has activated your YOUNGO Hub membership. Open the Hub to join a working group and add a photo on your profile.${data.actionUrl ? `\n\n${data.actionUrl}` : ''}${socialText ? `\n\nStay in touch\n${socialText}` : ''}`,
    }
  }

  if (templateKey === 'wg_session') {
    const title = singleLine(data.title || 'Working-group session', 160)
    const group = singleLine(data.groupName || 'Working group', 120)
    const when = singleLine(data.whenUtc, 120)
    const local = singleLine(data.localHint, 120)
    const registerUrl = safeUrl(data.registerUrl)
    const imageUrl = safeUrl(data.imageUrl)
    const hubUrl = safeUrl(data.actionUrl)
    const description = String(data.description || '').slice(0, 2000)
    const hook = singleLine(data.hook, 220)
    const intro = String(data.intro || '').slice(0, 1000)
    const closing = String(data.closing || '').slice(0, 320)
    const signOff = singleLine(data.signOff, 120)
    const agenda = (Array.isArray(data.agenda) ? data.agenda : [])
      .slice(0, 8)
      .map((item) => ({
        emoji: singleLine(item?.emoji, 12),
        text: singleLine(item?.text, 180),
      }))
      .filter((item) => item.text)
    const templated = Boolean(hook || intro || agenda.length || closing)
    const poster = imageUrl
      ? `<mj-image src="${imageUrl}" alt="${escapeHtml(`Poster: ${title}`)}" href="${hubUrl || imageUrl}" border-radius="10px" padding="8px 0 16px" fluid-on-mobile="true" />`
      : ''
    const hookBlock = hook
      ? `<mj-text font-size="19px" line-height="1.4" font-weight="700" color="#14251d" padding-top="4px" padding-bottom="8px">${escapeHtml(hook)}</mj-text>`
      : ''
    const agendaBlock = agenda.length
      ? `<mj-text font-size="16px" line-height="1.5" color="#14251d" padding-top="6px" padding-bottom="4px"><strong>🔍 What's on the agenda?</strong></mj-text>
         ${agenda
           .map(
             (item) =>
               `<mj-text font-size="15px" line-height="1.5" color="#14251d" padding-top="0" padding-bottom="4px">${escapeHtml(item.emoji || '•')}&nbsp; ${escapeHtml(item.text)}</mj-text>`,
           )
           .join('\n')}`
      : ''
    const whenBlock = `<mj-text css-class="ysWhen" font-size="16px" line-height="1.5" color="#14251d" padding-top="12px" padding-bottom="12px"><strong>${escapeHtml(when)}</strong>${
      local
        ? `<br /><span style="color:#4b5b54">${escapeHtml(local)}</span>`
        : `<br /><span style="color:#4b5b54">Open the Hub to see it in your own time zone.</span>`
    }</mj-text>`
    const closingBlock =
      closing || signOff
        ? `<mj-text font-size="15px" line-height="1.5" color="#14251d" padding-top="14px">${[
            closing,
            signOff,
          ]
            .filter(Boolean)
            .map((l) => escapeHtml(l))
            .join('<br />')}</mj-text>`
        : ''
    const buttons = [
      registerUrl
        ? `<mj-button href="${registerUrl}" background-color="#087f5b" color="#ffffff" border-radius="8px" font-weight="700" align="left" padding-bottom="8px">Register to join</mj-button>`
        : '',
      closingBlock,
      hubUrl
        ? `<mj-button href="${hubUrl}" css-class="ysSecondary" background-color="#e6f2ec" color="#065f44" border-radius="8px" font-weight="700" align="left">Open in YOUNGO Hub</mj-button>`
        : '',
    ].join('\n')
    const linkText = [
      registerUrl ? `Register to join: ${data.registerUrl}` : '',
      hubUrl ? `Open in YOUNGO Hub: ${data.actionUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    const textBody = templated
      ? [
          hook,
          intro,
          agenda.length
            ? `What's on the agenda?\n${agenda.map((i) => `${i.emoji || '-'} ${i.text}`).join('\n')}`
            : '',
          [when, local].filter(Boolean).join('\n'),
          description,
          linkText,
          [closing, signOff].filter(Boolean).join('\n'),
        ]
          .filter(Boolean)
          .join('\n\n')
      : `${when}${local ? `\n${local}` : ''}${description ? `\n\n${description}` : ''}${linkText ? `\n\n${linkText}` : ''}`
    const body = templated
      ? `${poster}${hookBlock}${paragraphs(intro)}${agendaBlock}${whenBlock}${paragraphs(description)}`
      : `${poster}${whenBlock}${paragraphs(description)}`
    return {
      subject: `${group}: ${title}`.slice(0, 200),
      eyebrow: `${group} · Session`,
      title,
      body,
      action: buttons,
      headExtra: `<mj-style>
        @media (prefers-color-scheme: dark) {
          body, .ysBody, div[role="article"], .ysFooter, .ysFooter table, .ysFooter td { background:#0f1714 !important; }
          .ysCard, .ysCard table, .ysCard td { background:#17211d !important; }
          .ysCard div, .ysWhen div { color:#e6eee9 !important; }
          .ysCard span { color:#b8c7bf !important; }
          .ysFooter div { color:#9fb1a8 !important; }
          .ysSecondary td, .ysSecondary a { background:#21342c !important; color:#bfe8d6 !important; }
        }
      </mj-style><mj-raw><meta name="color-scheme" content="light dark" /><meta name="supported-color-schemes" content="light dark" /></mj-raw>`,
      cardClass: 'ysCard',
      text: `${group} · Session\n\n${title}\n\n${textBody}`,
    }
  }

  if (templateKey === 'feedback-update') {
    const ref = singleLine(data.ref || 'your feedback', 20)
    const copy = {
      reply: {
        subject: `A reply about your feedback (${ref})`,
        title: 'The team replied to your feedback',
      },
      question: {
        subject: `A question about your feedback (${ref})`,
        title: 'Can you tell us a bit more?',
      },
      resolution: {
        subject: `Done: your feedback ${ref}`,
        title: 'Your suggestion is done',
      },
      decline: {
        subject: `An update on your feedback (${ref})`,
        title: 'An update on your feedback',
      },
    }[data.kind] || {
      subject: `An update on your feedback (${ref})`,
      title: 'An update on your feedback',
    }
    const greeting = data.recipientName
      ? `Hi ${singleLine(data.recipientName, 60)},`
      : 'Hi,'
    const where = singleLine(data.where, 160)
    const intro =
      {
        reply: `Thank you for your feedback${where ? ` on ${where}` : ''}. Someone from the YOUNGO Hub team wrote back:`,
        question: `Thank you for your feedback${where ? ` on ${where}` : ''}. To act on it we need a little more information:`,
        resolution: `Thank you for your feedback${where ? ` on ${where}` : ''}. We made a change because of it:`,
        decline: `Thank you for your feedback${where ? ` on ${where}` : ''}. We looked at it carefully and decided not to make this change for now:`,
      }[data.kind] ||
      `Thank you for your feedback${where ? ` on ${where}` : ''}.`
    const message = String(data.message || '').slice(0, 4000)
    const original = singleLine(data.original, 300)
    const linkUrl = safeUrl(data.linkUrl)
    const closing =
      {
        question:
          'You can answer from the button below. Your answer goes straight back to the team.',
        resolution:
          'If something still is not right, reply from the button below or send new feedback from the page.',
      }[data.kind] ||
      'You can read the whole conversation and reply from the button below.'
    const quoteBlock = message
      ? `<mj-text font-size="16px" line-height="1.6" color="#24342d" css-class="fbQuote" padding="8px 25px 8px 25px"><div style="border-left:3px solid #087f5b;padding:4px 0 4px 14px">${escapeHtml(message).replaceAll('\n', '<br />')}</div></mj-text>`
      : ''
    const linkBlock = linkUrl
      ? `<mj-text font-size="15px" line-height="1.5" color="#24342d"><a href="${linkUrl}" style="color:#087f5b;font-weight:700">See the change</a></mj-text>`
      : ''
    const originalBlock = original
      ? `<mj-text font-size="13px" line-height="1.5" color="#65736d" padding-top="14px">What you sent (${escapeHtml(ref)}): “${escapeHtml(original)}”</mj-text>`
      : ''
    return {
      subject: copy.subject,
      eyebrow: `Your feedback · ${ref}`,
      title: copy.title,
      body: `${paragraphs(`${greeting}\n\n${intro}`)}${quoteBlock}${linkBlock}${paragraphs(closing)}`,
      action: `${action}${originalBlock}`,
      text: [
        greeting,
        intro,
        message,
        data.linkUrl ? `See the change: ${data.linkUrl}` : '',
        closing,
        data.actionUrl
          ? `${data.actionLabel || 'Open'}: ${data.actionUrl}`
          : '',
        original ? `What you sent (${ref}): "${original}"` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      footerText:
        'You received this because you sent feedback on YOUNGO Hub and said the team may contact you about it.',
    }
  }

  const title = singleLine(data.title || 'YOUNGO Hub update')
  const message = String(data.message || '').slice(0, 4000)
  const formatted = emailHtmlForMjml(data.html || '')
  const labels = {
    announcement: 'Announcement',
    group_mail: 'Working group',
    digest: 'Your weekly digest',
    deadline: 'Deadline reminder',
    action_point: 'Action needed',
    policy_news: 'Policy news',
  }
  return {
    subject: title,
    eyebrow: labels[templateKey] || 'YOUNGO Hub',
    title,
    body: formatted
      ? `<mj-text font-size="16px" line-height="1.6" color="#24342d">${formatted}</mj-text>`
      : paragraphs(message),
    action,
    text: `${title}\n\n${message}${data.actionUrl ? `\n\n${data.actionUrl}` : ''}`,
  }
}

export async function renderEmailTemplate(
  templateKey,
  data = {},
  { unsubscribeUrl = null } = {},
) {
  const content = templateContent(templateKey, data)
  const unsubscribe = safeUrl(unsubscribeUrl)
  const footer = unsubscribe
    ? `<mj-text align="center" font-size="12px" line-height="1.5" color="#65736d">You received this because you enabled this category in YOUNGO Hub. <a href="${unsubscribe}" style="color:#087f5b">Unsubscribe from this category</a>.</mj-text>`
    : `<mj-text align="center" font-size="12px" line-height="1.5" color="#65736d">${escapeHtml(content.footerText || 'This account message was sent by YOUNGO Hub.')}</mj-text>`

  const source = `
    <mjml>
      <mj-head>
        <mj-title>${escapeHtml(content.subject)}</mj-title>
        <mj-preview>${escapeHtml(content.title)}</mj-preview>
        <mj-attributes>
          <mj-all font-family="Arial, Helvetica, sans-serif" />
        </mj-attributes>
        ${content.headExtra || ''}
      </mj-head>
      <mj-body background-color="#f2f6f3" width="600px"${content.cardClass ? ' css-class="ysBody"' : ''}>
        <mj-section background-color="#087f5b" padding="8px 0"></mj-section>
        <mj-section background-color="#ffffff" padding="32px 28px 20px"${content.cardClass ? ` css-class="${content.cardClass}"` : ''}>
          <mj-column>
            <mj-text color="#087f5b" font-size="12px" font-weight="700" letter-spacing="1px" text-transform="uppercase">${escapeHtml(content.eyebrow)}</mj-text>
            <mj-text color="#14251d" font-size="28px" line-height="1.2" font-weight="700" padding-top="4px">${escapeHtml(content.title)}</mj-text>
            ${content.body}
            ${content.action}
          </mj-column>
        </mj-section>
        <mj-section padding="18px 28px"${content.cardClass ? ' css-class="ysFooter"' : ''}>
          <mj-column>
            ${footer}
          </mj-column>
        </mj-section>
      </mj-body>
    </mjml>`

  const rendered = await mjml2html(source, { validationLevel: 'strict' })
  if (rendered.errors?.length) {
    throw new Error(`Email template is invalid: ${rendered.errors[0].message}`)
  }
  return {
    subject: content.subject,
    html: rendered.html,
    text: `${content.text}${unsubscribe ? `\n\nUnsubscribe from this category: ${unsubscribeUrl}` : ''}`,
  }
}
