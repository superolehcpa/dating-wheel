import fs from 'node:fs'
import path from 'node:path'
import type { PrismaClient } from '@prisma/client'
import { appConfig } from '@/lib/appconfig'

export interface DeletableProfileTarget {
  id: string
  userId: string
}

/**
 * Deletes profiles and their owning users inside one transaction, clearing
 * non-cascading RESTRICT FKs (LikedProfile, HiddenProfile), archiving shared
 * conversations, and cleaning uploaded image/voice directories on disk.
 */
export async function deleteProfilesAndUsers(
  prisma: PrismaClient,
  targets: DeletableProfileTarget[]
): Promise<number> {
  if (targets.length === 0) return 0

  const profileIds = targets.map((t) => t.id)
  const userIds = targets.map((t) => t.userId)

  const deletedUsers = await prisma.$transaction(async (tx) => {
    await tx.likedProfile.deleteMany({
      where: { OR: [{ fromId: { in: profileIds } }, { toId: { in: profileIds } }] },
    })
    await tx.hiddenProfile.deleteMany({
      where: { OR: [{ fromId: { in: profileIds } }, { toId: { in: profileIds } }] },
    })
    await tx.conversation.updateMany({
      where: {
        OR: [
          { profileAId: { in: profileIds } },
          { profileBId: { in: profileIds } },
          { initiatorProfileId: { in: profileIds } },
        ],
      },
      data: { status: 'ARCHIVED' },
    })
    await tx.profile.updateMany({
      where: { agencyOwnerId: { in: userIds } },
      data: { agencyOwnerId: null },
    })
    await tx.profile.deleteMany({ where: { id: { in: profileIds } } })
    const res = await tx.user.deleteMany({ where: { id: { in: userIds } } })
    return res.count
  })

  const mediaRoot = path.resolve(appConfig.MEDIA_UPLOAD_DIR)
  for (const pid of profileIds) {
    for (const subdir of ['images', 'voice']) {
      await fs.promises.rm(path.join(mediaRoot, subdir, pid), { recursive: true, force: true }).catch(() => {})
    }
  }

  return deletedUsers
}
