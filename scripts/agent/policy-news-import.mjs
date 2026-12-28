#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { canonicalResourceUrl } from '../../shared/resourceHub.js'
import { validatePolicyNews } from '../../shared/policyNews.js'
import { validateEditableContent } from '../../shared/contentValidation.js'
import {
  createHubClient,
  resolveHubOrigin,
  callHubContentTool,
} from './hubContentClient.mjs'

export function newsResource(input) {
  const url = canonicalResourceUrl(input.url)
  const policyNews = validatePolicyNews(input.policyNews)
  if (!policyNews.citations.includes(url))
    throw new Error('Citations must include the article URL.')
  const slug = `policy-news-${createHash('sha256').update(url).digest('hex').slice(0, 24)}`
  const payload = {
    ...input,
    slug,
    url,
    policyNews,
    pathway: 'research',
    type: 'article',
    topic: 'Policy',
    region: policyNews.stream === 'eu' ? 'eca' : 'global',
    language: input.language || 'English',
  }
  const result = validateEditableContent('resource', payload)
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.value
}

// Use one importer per Hub account. The content workflow retains human review;
// this adapter never reviews, publishes, edits existing candidates, or sends mail.
export async function importPolicyNews(inputs, client) {
  const payloads = inputs.map(newsResource)
  const listing = await callHubContentTool('list_content', {}, client)
  const known = new Map(
    [...(listing.publications || []), ...(listing.items || [])]
      .filter((item) => item.contentType === 'resource')
      .map((item) => [item.contentKey || item.payload?.slug, item]),
  )
  const results = []
  for (const payload of payloads) {
    const existing = known.get(payload.slug)
    if (existing) {
      results.push({ slug: payload.slug, status: 'already_recorded' })
      continue
    }
    const { item } = await callHubContentTool(
      'create_content_draft',
      { contentType: 'resource', payload },
      client,
    )
    // A failed submission leaves a visible draft. Do not automatically edit or
    // retry it: the owner can inspect and submit it in the content workspace.
    known.set(payload.slug, item)
    await callHubContentTool('submit_content_draft', { id: item.id }, client)
    results.push({
      slug: payload.slug,
      status: 'submitted_for_review',
      id: item.id,
    })
  }
  return results
}

async function main() {
  const filename = process.argv[2]
  if (!filename)
    throw new Error(
      'Usage: node scripts/agent/policy-news-import.mjs batch.json [--submit]',
    )
  const inputs = JSON.parse(await readFile(filename, 'utf8'))
  if (!Array.isArray(inputs) || inputs.length > 100)
    throw new Error('Use an array of at most 100 news items.')
  const payloads = inputs.map(newsResource)
  if (!process.argv.includes('--submit')) {
    console.log(JSON.stringify({ mode: 'preview', items: payloads }, null, 2))
    return
  }
  const client = createHubClient({
    origin: resolveHubOrigin(),
    token: process.env.HUB_TOKEN,
    email: process.env.HUB_EMAIL,
    password: process.env.HUB_PASSWORD,
  })
  console.log(JSON.stringify(await importPolicyNews(inputs, client), null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => {
    console.error(
      'Policy news import failed. Check batch validation, Hub connectivity and account permissions.',
    )
    process.exitCode = 1
  })
