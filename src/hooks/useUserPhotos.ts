import { useEffect, useMemo, useState } from 'react'
import { getUserProfile } from '@/services/users'

const photoCache = new Map<string, string | null>()
const inflight = new Map<string, Promise<string | null>>()

function fetchPhoto(uid: string): Promise<string | null> {
  if (photoCache.has(uid)) return Promise.resolve(photoCache.get(uid) ?? null)
  const existing = inflight.get(uid)
  if (existing) return existing
  const request = getUserProfile(uid)
    .then((profile) => profile?.photoURL?.trim() || null)
    .catch(() => null)
    .then((photo) => {
      photoCache.set(uid, photo)
      inflight.delete(uid)
      return photo
    })
  inflight.set(uid, request)
  return request
}

/** Fotos de perfil por uid; sem permissão ou sem foto, o uid fica sem entrada. */
export function useUserPhotos(uids: Array<string | null | undefined>): Record<string, string> {
  const key = useMemo(
    () => [...new Set(uids.filter((uid): uid is string => Boolean(uid)))].sort().join('|'),
    [uids],
  )
  const [photos, setPhotos] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!key) {
      setPhotos({})
      return
    }
    let cancelled = false
    const list = key.split('|')
    void Promise.all(list.map(async (uid) => [uid, await fetchPhoto(uid)] as const)).then(
      (entries) => {
        if (cancelled) return
        setPhotos(
          Object.fromEntries(
            entries.filter((entry): entry is readonly [string, string] => Boolean(entry[1])),
          ),
        )
      },
    )
    return () => {
      cancelled = true
    }
  }, [key])

  return photos
}
