import { Router } from 'express'
import { requireAccount } from './guards.js'
import {
  addStocktake,
  listStocktake,
  listStocktakeSubmissions,
  saveStocktakeSubmissions,
} from '../../lib/stocktake2026.js'

export const router = Router()

function send(res, error) {
  const status = error.status || 500
  if (status >= 500) console.error('stocktake-2026:', error.message)
  res.status(status).json({
    error: {
      code: error.code || 'server_error',
      message:
        status >= 500
          ? 'The 2026 record could not be saved. Try again.'
          : error.message,
      fields: error.fields,
    },
  })
}

router.get('/stocktake-2026', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  try {
    res.json(await listStocktake(account))
  } catch (error) {
    send(res, error)
  }
})

router.post('/stocktake-2026', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  try {
    const entry = await addStocktake(account, req.body || {})
    res.status(201).json({ entry })
  } catch (error) {
    send(res, error)
  }
})

router.get('/stocktake-2026/submissions', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  try {
    res.json(await listStocktakeSubmissions(account))
  } catch (error) {
    send(res, error)
  }
})

router.put('/stocktake-2026/submissions', async (req, res) => {
  const account = await requireAccount(req, res)
  if (!account) return
  try {
    res.json({
      report: await saveStocktakeSubmissions(account, req.body || {}),
    })
  } catch (error) {
    send(res, error)
  }
})
