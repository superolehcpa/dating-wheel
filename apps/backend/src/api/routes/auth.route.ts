import { randomUUID } from 'crypto'
import { FastifyInstance, FastifyPluginAsync, FastifyReply } from 'fastify'
import type { User } from '@zod/generated'
import { notifierService } from '@/services/notifier.service'
import { UserService } from '@/services/user.service'
import { RefreshTokenService } from '@/services/refresh-token.service'
import { createNewUserSession, getExistingUserSession } from '@/services/auth-session'
import { rateLimitConfig, sendError, sendUnauthorizedError } from '../helpers'
import { CaptchaService } from '@/services/captcha.service'
import { appConfig } from '@/lib/appconfig'
import { brandForHost } from '@/lib/brand'
import brandHostPlugin from '@/plugins/brand-host'
import { sendWelcomeMailToProfile } from '@/services/system-broadcast.service'
import { normalizeLocale } from '@shared/i18n/locales'
import '@fastify/cookie'

import {
  PasswordLoginPayloadSchema,
  RegisterUserPayloadSchema,
  UserIdentifyPayloadSchema,
  VerifyTokenPayloadSchema,
  type LoginUser,
} from '@zod/user/user.dto'
import type {
  VerifyTokenResponse,
  RefreshTokenResponse,
  SendMagicLinkResponse,
  WsTicketResponse,
} from '@zod/apiResponse.dto'
import { JwtPayload } from '@zod/user/user.dto'
import { AuthErrorCodes } from '@zod/user/auth.dto'
import {
  createSessionJwt,
  setSessionCookie,
  setRefreshCookie,
  clearSessionCookie,
  clearRefreshCookie,
  setOriginCookie,
  getSessionCookie,
  getRefreshCookie,
} from '@/lib/session'

const WS_TICKET_TTL = 30 // seconds

const authRoutes: FastifyPluginAsync = async (fastify) => {
  // Auth routes spend login and refresh tokens and then set brand-scoped
  // cookies, so a host no brand serves is rejected before any of them runs.
  // Scoped to these routes: internal callers (the admin MCP) reach the rest of
  // the API by container hostname.
  await fastify.register(brandHostPlugin)

  const userService = UserService.getInstance()
  const captchaService = new CaptchaService(appConfig.ALTCHA_HMAC_KEY)
  const refreshTokenService = new RefreshTokenService(fastify.redis)

  async function issueSessionAndCookies(
    reply: FastifyReply,
    user: User,
    session: NonNullable<Awaited<ReturnType<typeof getExistingUserSession>>>
  ): Promise<string> {
    const jwt = await createSessionJwt(fastify, session.sessionData, session.isOnboarded)
    // TODO: profileId in the refresh token is redundant with session data — remove in follow-up
    const refreshToken = await refreshTokenService.create(
      user.id,
      session.profileId,
      user.tokenVersion
    )
    setSessionCookie(reply, jwt)
    setRefreshCookie(reply, refreshToken)
    setOriginCookie(reply, user.originDomain)
    return jwt
  }

  /**
   * POST /register
   * Direct email + password registration for regular users without email confirmation links.
   */
  fastify.post(
    '/register',
    {
      config: {
        ...rateLimitConfig(fastify, '1 minute', 30, AuthErrorCodes.RATE_LIMITED),
      },
    },
    async (req, reply) => {
      try {
        const params = RegisterUserPayloadSchema.safeParse(req.body)
        if (!params.success) {
          const message = params.error.issues[0]?.message || 'Invalid registration data'
          return reply.code(400).send({ success: false, code: AuthErrorCodes.INVALID_INPUT, message })
        }

        const brand = brandForHost(req.hostname)
        const result = await userService.registerWithPassword({
          ...params.data,
          language: normalizeLocale(params.data.language || brand.fallbackLocale, brand.fallbackLocale),
          originDomain: brand.domain,
        })

        if (!result.success) {
          const status = result.code === AuthErrorCodes.EMAIL_TAKEN ? 409 : 400
          return reply.code(status).send({ success: false, code: result.code, message: result.message })
        }

        const session =
          (await getExistingUserSession(result.user)) ?? (await createNewUserSession(result.user))
        if (!session) return sendError(reply, 404, 'Profile not found')

        await sendWelcomeMailToProfile(fastify.prisma, session.profileId, { fastify }).catch((err) => {
          fastify.log.warn({ err }, 'Failed to send official DatingWheel welcome mail')
        })

        const jwt = await issueSessionAndCookies(reply, result.user, session)
        const response: VerifyTokenResponse = { success: true, token: jwt }
        return reply.code(200).send(response)
      } catch (error) {
        fastify.log.error({ err: error }, 'Error during direct registration')
        return reply.code(500).send({
          success: false,
          code: AuthErrorCodes.INTERNAL_ERROR,
          message: 'Registration failed',
        })
      }
    }
  )

  /**
   * POST /login
   * Direct email + password sign-in without email links.
   */
  fastify.post(
    '/login',
    {
      config: {
        ...rateLimitConfig(fastify, '1 minute', 30, AuthErrorCodes.RATE_LIMITED),
      },
    },
    async (req, reply) => {
      try {
        const params = PasswordLoginPayloadSchema.safeParse(req.body)
        if (!params.success) {
          const message = params.error.issues[0]?.message || 'Email and password are required'
          return reply.code(400).send({ success: false, code: AuthErrorCodes.INVALID_INPUT, message })
        }

        const result = await userService.loginWithPassword({
          ...params.data,
          allowBootstrapWithoutPassword:
            appConfig.DEV_AUTH_BYPASS_ENABLED && appConfig.NODE_ENV !== 'production',
        })

        if (!result.success) {
          const status =
            result.code === AuthErrorCodes.ACCOUNT_DISABLED
              ? 403
              : result.code === AuthErrorCodes.INVALID_INPUT
                ? 400
                : 401
          return reply.code(status).send({ success: false, code: result.code, message: result.message })
        }

        const session =
          (await getExistingUserSession(result.user)) ?? (await createNewUserSession(result.user))
        if (!session) return sendError(reply, 404, 'Profile not found')

        const jwt = await issueSessionAndCookies(reply, result.user, session)
        const response: VerifyTokenResponse = { success: true, token: jwt }
        return reply.code(200).send(response)
      } catch (error) {
        fastify.log.error({ err: error }, 'Error during password login')
        return reply.code(500).send({
          success: false,
          code: AuthErrorCodes.INTERNAL_ERROR,
          message: 'Login failed',
        })
      }
    }
  )

  /**
   * POST /verify-token
   * Validates a magic-link token, creates or resumes a user session.
   * POST only: mail gateways and link scanners prefetch with GET, so a GET
   * that spent the single-use token would leave the user with a dead link.
   * Sets __session and __refresh cookies on success.
   * @body {string} token - The magic-link or OTP token
   * @returns {VerifyTokenResponse} JWT access token (refresh token set via httpOnly cookie)
   */
  fastify.post(
    '/verify-token',
    {
      config: {
        ...rateLimitConfig(fastify, '3 minute', 5, AuthErrorCodes.RATE_LIMITED),
      },
    },
    async (req, reply) => {
      try {
        const params = VerifyTokenPayloadSchema.safeParse(req.body)
        if (!params.success) {
          return reply.code(400).send({ code: 'AUTH_INVALID_INPUT' })
        }
        const { token } = params.data
        const result = await userService.validateLoginToken(token)
        if (!result.success) {
          return reply.code(422).send({ code: result.code, message: result.message })
        }

        const { user, isNewUser } = result

        // disabled for now.
        // if (isNewUser && user.email) {
        //   await notifierService.notifyUser('' + user.id, 'welcome', {
        //     path: '/me',
        //   })
        // }

        const session = isNewUser
          ? await createNewUserSession(user)
          : await getExistingUserSession(user)
        if (!session) return sendError(reply, 404, 'Profile not found')

        if (isNewUser) {
          await sendWelcomeMailToProfile(fastify.prisma, session.profileId, { fastify }).catch((err) => {
            fastify.log.warn({ err }, 'Failed to send official DatingWheel welcome mail')
          })
        }

        const jwt = await issueSessionAndCookies(reply, user, session)

        const response: VerifyTokenResponse = { success: true, token: jwt }
        reply.code(200).send(response)
      } catch (error) {
        return reply.code(500).send({ code: 'AUTH_INTERNAL_ERROR' })
      }
    }
  )

  /**
   * POST /refresh
   * Issues a new JWT using the expired __session cookie and __refresh cookie.
   * No request body needed — both tokens are read from cookies.
   * @returns {RefreshTokenResponse} New JWT (new refresh token set via httpOnly cookie)
   */
  fastify.post(
    '/refresh',
    {
      config: {
        ...rateLimitConfig(fastify, '1 minute', 10),
      },
    },
    async (req, reply) => {
      const refreshToken = getRefreshCookie(req)
      if (!refreshToken) {
        return sendUnauthorizedError(reply, 'Missing refresh token')
      }

      const expiredJwt = getSessionCookie(req)
      if (!expiredJwt) {
        return sendUnauthorizedError(reply, 'Missing session cookie')
      }

      // Verify JWT signature but ignore expiration to get userId
      let jwtPayload: JwtPayload
      try {
        jwtPayload = fastify.jwt.verify(expiredJwt, { ignoreExpiration: true }) as JwtPayload
        if (!jwtPayload?.userId) {
          return sendUnauthorizedError(reply, 'Invalid token')
        }
      } catch {
        return sendUnauthorizedError(reply, 'Invalid token')
      }

      const tokenData = await refreshTokenService.validate(refreshToken, jwtPayload.userId)
      if (!tokenData) {
        return sendUnauthorizedError(reply, 'Invalid or expired refresh token')
      }

      // Verify tokenVersion matches
      if (tokenData.tokenVersion !== jwtPayload.tokenVersion) {
        // Token has been revoked — clean up this refresh token
        await refreshTokenService.delete(refreshToken, jwtPayload.userId)
        return sendUnauthorizedError(reply, 'Token revoked')
      }

      // Fetch current user to verify tokenVersion hasn't been bumped
      const user = await userService.getUserById(tokenData.userId)
      if (!user) {
        return sendUnauthorizedError(reply, 'User not found')
      }

      if (user.tokenVersion !== tokenData.tokenVersion) {
        // tokenVersion was bumped (e.g. password change, logout-all)
        await refreshTokenService.delete(refreshToken, jwtPayload.userId)
        return sendUnauthorizedError(reply, 'Token revoked')
      }

      const session = await getExistingUserSession(user)
      if (!session) return sendUnauthorizedError(reply, 'Profile not found')

      // Issue new JWT and refresh token.
      // The new JWT replaces the old one — delete its session so it can't be
      // reused (a not-yet-expired JWT would otherwise stay valid). Delete
      // before creating: a refresh in the same second as issuance signs an
      // identical JWT (same claims, same iat, no jti), and deleting afterwards
      // would remove the new session. In that case the "new" token is the old
      // one, which is fine — only the refresh token is actually rotated.
      //
      // Edge case: user.tokenVersion was read above, before these writes. If
      // the user's sessions are revoked (deleteUserSessions + tokenVersion
      // bump) in between, the session created here survives with the old
      // tokenVersion; session-auth compares the JWT only against the session
      // copy, never the DB.
      await fastify.deleteSession(expiredJwt, jwtPayload.userId)
      const newJwt = await createSessionJwt(fastify, session.sessionData, session.isOnboarded)

      const newRefreshToken = await refreshTokenService.create(
        user.id,
        session.profileId,
        user.tokenVersion
      )

      // Delete old refresh token
      await refreshTokenService.delete(refreshToken, jwtPayload.userId)

      setSessionCookie(reply, newJwt)
      setRefreshCookie(reply, newRefreshToken)
      setOriginCookie(reply, user.originDomain)

      const response: RefreshTokenResponse = { success: true, token: newJwt }
      reply.code(200).send(response)
    }
  )

  /**
   * POST /send-magic-link
   * Sends a magic-link login email to the given identifier.
   * Creates the user if they don't exist yet.
   * @body {string} email - Email address (send email link)
   * @body {string} captchaSolution - ALTCHA captcha solution
   * @body {string} [language] - Preferred language code
   * @body {string} [redirect] - In-app path to land on after login
   * @returns {SendMagicLinkResponse} User info + status ('login' | 'register')
   */
  fastify.post(
    '/send-magic-link',
    {
      config: {
        ...rateLimitConfig(fastify, '3 minute', 5, AuthErrorCodes.RATE_LIMITED),
      },
    },
    async (req, reply) => {
      const params = UserIdentifyPayloadSchema.safeParse(req.body)
      if (!params.success) {
        return reply.code(400).send({ code: 'AUTH_MISSING_FIELD' })
      }

      const { email, captchaSolution, language, redirect } = params.data

      try {
        const captchaOk = await captchaService.validate(captchaSolution)
        if (!captchaOk) {
          return reply.code(403).send({ code: 'AUTH_INVALID_CAPTCHA' })
        }
      } catch (err: any) {
        fastify.log.error('Captcha validation error', err)
        return reply.code(500).send({ code: 'AUTH_INTERNAL_ERROR' })
      }

      // A new user belongs to the brand they signed up on. In dev the vite
      // proxy rewrites Host to localhost (changeOrigin), which is the dev brand.
      // A language without translations becomes that brand's fallback locale.
      const brand = brandForHost(req.hostname)
      const { user, isNewUser, token } = await userService.setLoginToken(
        { email },
        normalizeLocale(language, brand.fallbackLocale),
        brand.domain
      )

      const userReturned: LoginUser = {
        id: user.id,
        email: user.email,
        phonenumber: user.phonenumber,
        language: user.language,
        isPushNotificationEnabled: user.isPushNotificationEnabled,
      }

      // Stamp __o authoritatively so the frontend inline redirect and the
      // sidecar route the user to their home brand. The magic-link email is
      // branded by the notifier from the user's originDomain.
      // TODO this code can be retired once the migration window for moving
      // existing users to new brand domains expires.
      setOriginCookie(reply, user.originDomain)

      // `redirect` rides along in the emailed link so the deep link survives
      // the link being opened in another tab, browser or device.
      const query = new URLSearchParams({ token, ...(redirect && { redirect }) })
      await notifierService.notifyUser(user.id, 'login_link', {
        path: `/magic-link?${query}`,
      })

      const response: SendMagicLinkResponse = {
        success: true,
        user: userReturned,
        status: isNewUser ? 'register' : 'login',
      }
      return reply.code(200).send(response)
    }
  )

  /**
   * POST /logout
   * Revokes the current session and its associated refresh token only.
   * Other active sessions (other devices/browsers) are not affected.
   * @returns {{ success: boolean }}
   */
  fastify.post(
    '/logout',
    {
      onRequest: [fastify.authenticate],
    },
    async (req, reply) => {
      try {
        // Delete current session and its refresh token only — do not bump
        // tokenVersion, which would invalidate all other active sessions
        // (other devices/browsers) since we have no "logout all" feature.
        await req.deleteSession()
        const refreshToken = getRefreshCookie(req)
        if (refreshToken) {
          await refreshTokenService.delete(refreshToken, req.user.userId)
        }
        clearSessionCookie(reply)
        clearRefreshCookie(reply)
        return reply.code(200).send({ success: true })
      } catch (error) {
        fastify.log.error({ err: error }, 'Error during logout')
        return sendError(reply, 500, 'Logout failed')
      }
    }
  )

  /**
   * GET /ws-ticket
   * Generates a short-lived ticket (30s) for authenticating a WebSocket connection.
   * @returns {WsTicketResponse} { ticket: string }
   */
  fastify.get(
    '/ws-ticket',
    {
      onRequest: [fastify.authenticate],
    },
    async (req, reply) => {
      const ticket = randomUUID()
      const data = {
        userId: req.user.userId,
        profileId: req.user.profileId,
      }
      await fastify.redis.set(`ws-ticket:${ticket}`, JSON.stringify(data), 'EX', WS_TICKET_TTL)
      const response: WsTicketResponse = { success: true, ticket }
      return reply.code(200).send(response)
    }
  )

  // Dev-only: retrieve the latest OTP for a given authId (skips Mailpit)
  if (appConfig.DEV_AUTH_BYPASS_ENABLED && appConfig.NODE_ENV !== 'production') {
    /**
     * GET /dev/latest-token (dev only)
     * Returns the most recent login token for a given authId, bypassing email/SMS delivery.
     * @query {string} authId - The user's email or phone number
     * @returns {{ token: string }}
     */
    fastify.get('/dev/latest-token', async (req, reply) => {
      const { authId } = req.query as { authId?: string }
      if (!authId) {
        return reply.code(400).send({ code: 'MISSING_AUTH_ID' })
      }

      const user = await userService.findByAuthId(authId)
      if (!user?.loginToken) {
        return reply.code(404).send({ code: 'NO_PENDING_TOKEN' })
      }

      return reply.code(200).send({ token: user.loginToken })
    })

    /**
     * GET /dev/demo-accounts (dev/MVP only)
     * Lists seeded demo accounts so the UI can offer one-click login and account switching.
     */
    fastify.get('/dev/demo-accounts', async (_req, reply) => {
      const users = await fastify.prisma.user.findMany({
        where: {
          OR: [{ email: 'me@example.org' }, { email: { endsWith: '@velvet.local' } }],
        },
        include: {
          profile: {
            select: {
              id: true,
              profileKind: true,
              publicName: true,
              country: true,
              cityName: true,
              credits: true,
              isVerified: true,
              isFreeAccount: true,
              earnedCredits: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      })

      const accounts = users
        .filter((u) => u.email && u.profile)
        .map((u) => ({
          email: u.email!,
          roles: u.roles,
          isAdmin: u.roles.includes('admin'),
          isAgency: u.isAgency,
          agencyTitle: u.agencyTitle,
          profileId: u.profile!.id,
          profileKind: u.profile!.profileKind,
          publicName: u.profile!.publicName,
          cityName: u.profile!.cityName,
          country: u.profile!.country,
          credits: u.profile!.credits,
          isVerified: u.profile!.isVerified,
          isFreeAccount: u.profile!.isFreeAccount,
          earnedCredits: u.profile!.earnedCredits,
        }))
        .sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin) || Number(b.isAgency) - Number(a.isAgency))

      return reply.code(200).send({ success: true, accounts })
    })

    /**
     * POST /dev/quick-login (dev/MVP only)
     * Issues a normal session JWT and cookies for a demo account without email/captcha round-trips.
     */
    fastify.post('/dev/quick-login', async (req, reply) => {
      const body = (req.body as { email?: string } | undefined) ?? {}
      const targetEmail = (body.email || 'me@example.org').trim().toLowerCase()

      const user = await fastify.prisma.user.findUnique({ where: { email: targetEmail } })
      if (!user) {
        return reply.code(404).send({ success: false, code: 'USER_NOT_FOUND' })
      }

      const session = (await getExistingUserSession(user)) ?? (await createNewUserSession(user))
      if (!session) {
        return sendError(reply, 404, 'Profile not found')
      }

      const jwt = await issueSessionAndCookies(reply, user, session)

      const response: VerifyTokenResponse = { success: true, token: jwt }
      return reply.code(200).send(response)
    })

    /** GET /dev/session-check — checks whether current cookie is an admin session without throwing 401/403 */
    fastify.get('/dev/session-check', async (req, reply) => {
      try {
        const token = getSessionCookie(req)
        if (!token) return reply.send({ isAdmin: false })
        const decoded = fastify.jwt.verify<JwtPayload>(token)
        const user = await fastify.prisma.user.findUnique({
          where: { id: decoded.userId },
          select: { roles: true },
        })
        return reply.send({ isAdmin: Boolean(user?.roles.includes('admin')) })
      } catch {
        return reply.send({ isAdmin: false })
      }
    })
  }
}

export default authRoutes
