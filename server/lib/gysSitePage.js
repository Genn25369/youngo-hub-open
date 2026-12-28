function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function safe(value) {
  return escapeHtml(value)
}

function safeText(value) {
  return escapeHtml(value).replaceAll('\n', '<br />')
}

function linkList(links) {
  return (links || [])
    .map(
      (link) =>
        `<a href="${safe(link.url)}" target="_blank" rel="noreferrer noopener">${safe(link.label)}</a>`,
    )
    .join('')
}

export function renderGysSiteHome(gys) {
  const current = gys?.current || {}
  const updates = gys?.updates || []
  const process = gys?.process || []
  const priorities = gys?.priorities || []
  const archive = gys?.archive || []
  const editionBits = [current.edition, current.location, current.targetSession]
    .filter(Boolean)
    .join(' · ')
  const deadline = current.inputsDeadlineAt
    ? new Date(current.inputsDeadlineAt).toISOString().slice(0, 10)
    : ''
  const updateItems = updates
    .map(
      (item) => `<article class="card">
        <h3>${safe(item.title)}</h3>
        <p class="meta">${safe((item.publishedAt || '').slice(0, 10))}</p>
        <p>${safeText(item.body)}</p>
      </article>`,
    )
    .join('\n')
  const processItems = process
    .map(
      (item, index) => `<li class="card">
        <span class="step">${index + 1}</span>
        <div><h3>${safe(item.step)}</h3><p>${safeText(item.body)}</p></div>
      </li>`,
    )
    .join('\n')
  const priorityItems = priorities
    .map(
      (item) => `<article class="card">
        <p class="eyebrow">${safe(item.group || '')}</p>
        <h3>${safe(item.title)}</h3>
        <p>${safeText(item.body)}</p>
      </article>`,
    )
    .join('\n')
  const archiveItems = archive
    .map(
      (
        item,
      ) => `<article class="card"${item.year === 2026 ? ' id="editions"' : ''}>
        <h3>${safe(item.edition)}</h3>
        <p class="meta">${safe(item.year)}${item.host ? ` · ${safe(item.host)}` : ''}</p>
        <p class="links">${linkList(item.links)}</p>
      </article>`,
    )
    .join('\n')

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${safe(current.title || 'Global Youth Statement')}</title>
  <meta name="description" content="${safe(current.intro || 'The Global Youth Statement.')}"/>
  <link rel="canonical" href="https://gys.youngohub.org/"/>
  <link rel="icon" href="/favicon.ico"/>
  <link rel="stylesheet" href="/gys-home.css"/>
</head>
<body>
  <header class="hero">
    <p class="eyebrow">Global Youth Statement</p>
    <h1>${safe(current.title || 'Global Youth Statement')}</h1>
    ${editionBits ? `<p class="meta">${safe(editionBits)}</p>` : ''}
    <p class="lead">${safeText(current.intro || '')}</p>
    ${current.note ? `<p>${safeText(current.note)}</p>` : ''}
    <p class="actions">
      ${current.fullUrl ? `<a class="btn" href="${safe(current.fullUrl)}">Read the statement</a>` : ''}
      ${current.inputsUrl ? `<a class="btn btn-primary" href="${safe(current.inputsUrl)}">Submit inputs${deadline ? ` · closes ${safe(deadline)}` : ''}</a>` : ''}
      <a class="btn" href="/cop31.html">COP31 outcomes comparison</a>
      <a class="btn" href="https://www.youngohub.org/gys">Open the Hub page</a>
    </p>
  </header>
  ${updates.length ? `<section><h2>Process updates</h2><div class="stack">${updateItems}</div></section>` : ''}
  ${process.length ? `<section id="key-points"><h2>How the statement is developed</h2><ol class="steps">${processItems}</ol></section>` : ''}
  ${priorities.length ? `<section id="priorities"><h2>Policy priorities</h2><div class="grid">${priorityItems}</div></section>` : ''}
  <section>
    <h2>Previous statements</h2>
    <div class="grid">${archiveItems}</div>
  </section>
  <footer>
    <p>Global Youth Statement · People. Planet. Possibilities.</p>
    <p><a href="https://www.youngohub.org/">YOUNGO Hub</a> · <a href="/cop31.html">COP31 outcomes</a></p>
  </footer>
</body>
</html>`
}
