import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { appConfig } from '@/lib/appconfig'
import { appConfigSchema } from '@shared/zod/config/appConfig.schema'

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), '../..'),
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '../..'),
    path.resolve(__dirname, '../../..'),
    path.resolve(__dirname, '../../../..'),
  ]
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'apps/frontend')) &&
      fs.existsSync(path.join(dir, 'apps/admin'))
    ) {
      return dir
    }
  }
  return process.cwd()
}

function buildConfigJs(): string {
  const defaultBrand = appConfig.brands[0]
  const siteName = defaultBrand?.siteName ?? process.env.SITE_NAME ?? 'Dating Wheel'
  const domain = defaultBrand?.domain ?? process.env.DOMAIN ?? 'localhost'
  const fallbackLocale = defaultBrand?.fallbackLocale ?? process.env.FALLBACK_LOCALE ?? 'en'
  const frontendUrl =
    process.env.FRONTEND_URL || defaultBrand?.frontendUrl || `http://localhost:${appConfig.API_PORT}`

  const schemaKeys = Object.keys(appConfigSchema.shape)
  const rawSubset = Object.fromEntries(
    schemaKeys
      .map((k) => [k, process.env[k]])
      .filter(([, v]) => v !== undefined)
  )
  const parsed = appConfigSchema.safeParse({
    ...rawSubset,
    API_BASE_URL: process.env.API_BASE_URL || '/api',
    WS_BASE_URL: process.env.WS_BASE_URL || '/ws',
    MEDIA_URL_BASE: appConfig.MEDIA_URL_BASE || '/user-content',
    SITE_NAME: siteName,
    DOMAIN: domain,
    FALLBACK_LOCALE: fallbackLocale,
    FRONTEND_URL: frontendUrl,
    DEV_AUTH_BYPASS_ENABLED: appConfig.DEV_AUTH_BYPASS_ENABLED ? 'true' : 'false',
  })
  const data = parsed.success
    ? parsed.data
    : {
        API_BASE_URL: '/api',
        FRONTEND_URL: frontendUrl,
        WS_BASE_URL: '/ws',
        MEDIA_URL_BASE: appConfig.MEDIA_URL_BASE || '/user-content',
        NODE_ENV: appConfig.NODE_ENV,
        DOMAIN: domain,
        SITE_NAME: siteName,
        FALLBACK_LOCALE: fallbackLocale,
        DEV_AUTH_BYPASS_ENABLED: appConfig.DEV_AUTH_BYPASS_ENABLED,
      }
  return `window.__APP_CONFIG__ = ${JSON.stringify(data)};\n`
}

async function sendStaticFile(
  reply: FastifyReply,
  rootDir: string,
  reqSubPath: string,
  cacheControl: string
): Promise<boolean> {
  const cleaned = reqSubPath.split('?')[0].replace(/^\/+/, '')
  const resolvedRoot = path.resolve(rootDir)
  const target = path.resolve(resolvedRoot, cleaned)
  if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) {
    return false
  }
  try {
    const stat = await fsp.stat(target)
    if (!stat.isFile()) return false
    const ext = path.extname(target).toLowerCase()
    const contentType = MIME_TYPES[ext] || 'application/octet-stream'
    reply.header('Content-Type', contentType)
    reply.header('Cache-Control', ext === '.html' ? 'no-cache' : cacheControl)
    reply.header('Accept-Ranges', 'bytes')
    reply.send(fs.createReadStream(target))
    return true
  } catch {
    return false
  }
}

async function sendSpaFallback(
  reply: FastifyReply,
  distDir: string,
  replacements?: Record<string, string>
): Promise<boolean> {
  const indexPath = path.resolve(distDir, 'index.html')
  try {
    let html = await fsp.readFile(indexPath, 'utf-8')
    if (replacements) {
      for (const [needle, value] of Object.entries(replacements)) {
        html = html.split(needle).join(value)
      }
    }
    reply.header('Content-Type', 'text/html; charset=utf-8')
    reply.header('Cache-Control', 'no-cache')
    reply.send(html)
    return true
  } catch {
    return false
  }
}

/**
 * Serves runtime /config.js, uploaded media under MEDIA_URL_BASE, the Admin
 * SPA under /admin/, and the Frontend SPA at / from the single Fastify server.
 */
export function registerMvpStatic(app: FastifyInstance<any, any, any, any>): void {
  const repoRoot = findRepoRoot()
  const frontendDist = path.join(repoRoot, 'apps/frontend/dist')
  const adminDist = path.join(repoRoot, 'apps/admin/dist')
  const mediaRoot = path.resolve(appConfig.MEDIA_UPLOAD_DIR)
  const mediaPrefix = (appConfig.MEDIA_URL_BASE || '/user-content').replace(/\/+$/, '')
  const siteName = appConfig.brands[0]?.siteName ?? process.env.SITE_NAME ?? 'Dating Wheel'
  const fallbackLocale = appConfig.brands[0]?.fallbackLocale ?? 'en'
  const htmlReplacements = {
    '${SITE_NAME}': siteName,
    'lang=""': `lang="${fallbackLocale}"`,
  }

  app.get('/favicon.ico', async (_req, reply) => {
    if (await sendStaticFile(reply, frontendDist, 'assets/favicon.ico', 'public, max-age=86400')) {
      return reply
    }
    return reply.code(404).send({ success: false, message: 'Not found' })
  })

  app.get('/config.js', async (_req, reply) => {
    reply
      .header('Content-Type', 'application/javascript; charset=utf-8')
      .header('Cache-Control', 'no-cache')
      .send(buildConfigJs())
  })

  app.get('/admin/config.js', async (_req, reply) => {
    reply
      .header('Content-Type', 'application/javascript; charset=utf-8')
      .header('Cache-Control', 'no-cache')
      .send(buildConfigJs())
  })

  app.get(`${mediaPrefix}/*`, async (req, reply) => {
    const wildcard = ((req.params as Record<string, string>)['*'] || '').replace(/^\/+/, '')
    const ok = await sendStaticFile(reply, mediaRoot, wildcard, 'public, max-age=3600')
    if (!ok) {
      return reply.code(404).send({ success: false, message: 'Media not found' })
    }
    return reply
  })

  app.get('/admin', async (_req, reply) => {
    return reply.redirect('/admin/', 302)
  })

  app.get('/admin/*', async (req, reply) => {
    const rawWildcard = (req.params as Record<string, string>)['*'] || ''
    const rel = rawWildcard.split('?')[0].replace(/^\/+/, '')
    if (rel && (await sendStaticFile(reply, adminDist, rel, 'public, max-age=3600'))) {
      return reply
    }
    if (path.extname(rel)) {
      return reply.code(404).send({ success: false, message: 'Asset not found' })
    }
    if (await sendSpaFallback(reply, adminDist)) {
      return reply
    }
    return reply.code(503).send({
      success: false,
      message: 'Admin build not found (run pnpm --filter admin build)',
    })
  })

  app.setNotFoundHandler(async (req, reply) => {
    const reqPath = (req.raw.url || '/').split('?')[0]
    if (
      reqPath === '/api' ||
      reqPath.startsWith('/api/') ||
      reqPath.startsWith('/ws/') ||
      reqPath.startsWith(`${mediaPrefix}/`)
    ) {
      return reply.code(404).send({ success: false, message: 'Not found' })
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return reply.code(404).send({ success: false, message: 'Not found' })
    }
    const rel = reqPath.replace(/^\/+/, '')
    if (rel && (await sendStaticFile(reply, frontendDist, rel, 'public, max-age=3600'))) {
      return reply
    }
    if (path.extname(rel)) {
      return reply.code(404).send({ success: false, message: 'Asset not found' })
    }
    if (await sendSpaFallback(reply, frontendDist, htmlReplacements)) {
      return reply
    }
    return reply.code(503).send({
      success: false,
      message: 'Frontend build not found (run pnpm --filter frontend build)',
    })
  })
}
