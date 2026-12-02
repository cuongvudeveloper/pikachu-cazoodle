import { useRef, useState } from 'react'
import { api } from '../lib/api'
import { useAuth, type AuthUser } from '../lib/auth'
import { AvatarImageError, prepareAvatar } from '../lib/avatarImage'
import { cx } from '../lib/cx'
import { Avatar, Button, Input, useToast } from '../ui'

const SWATCHES = ['#e1b75a', '#d24a3e', '#4cc9a0', '#5b8def', '#b07cf0', '#f08a5d', '#3fb4c4', '#e66fa0', '#9aa7c7', '#8bc34a']

const IMAGE_ERRORS: Record<AvatarImageError['reason'], string> = {
  not_image: 'Tệp bạn chọn không phải ảnh. Hãy chọn một tệp ảnh.',
  too_large: 'Ảnh quá lớn. Hãy chọn ảnh dưới 20 MB.',
  unreadable: 'Không đọc được ảnh này. Bạn thử một ảnh JPG hoặc PNG khác.',
}

/**
 * Edit display name, bio and avatar colour (PATCH /api/account/profile). The profile picture is uploaded
 * or removed right away (POST /api/account/avatar, /avatar/delete), independent of the Save button.
 */
export function ProfileForm({ user, onSaved }: { user: AuthUser; onSaved?: (u: AuthUser) => void }) {
  const { setUser } = useAuth()
  const toast = useToast()
  const [displayName, setDisplayName] = useState(user.displayName)
  const [bio, setBio] = useState(user.bio)
  const [color, setColor] = useState(user.avatarColor)
  const [busy, setBusy] = useState(false)
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const nameError = displayName.trim().length === 0 ? 'Hãy nhập tên hiển thị.' : null
  const dirty = displayName !== user.displayName || bio !== user.bio || color !== user.avatarColor

  const save = async () => {
    if (nameError) return
    setBusy(true)
    try {
      const res = await api.updateProfile({ displayName: displayName.trim(), bio: bio.trim(), avatarColor: color })
      if (res.user) {
        setUser(res.user)
        onSaved?.(res.user)
      }
      toast.success('Đã lưu hồ sơ.')
    } catch (err) {
      toast.fromError(err)
    } finally {
      setBusy(false)
    }
  }

  const applyAvatar = (res: { user: AuthUser | null }, message: string) => {
    if (!res.user) return
    setAvatarUrl(res.user.avatarUrl)
    // Only the picture changed on the server: unsaved name/bio/colour edits stay in the form, and the
    // dialog stays open (onSaved is for the Save button).
    setUser(res.user)
    toast.success(message)
  }

  const uploadAvatar = async (file: File) => {
    setAvatarBusy(true)
    try {
      const image = await prepareAvatar(file)
      applyAvatar(await api.uploadAvatar({ image }), 'Đã cập nhật ảnh đại diện.')
    } catch (err) {
      if (err instanceof AvatarImageError) toast.error(IMAGE_ERRORS[err.reason])
      else toast.fromError(err)
    } finally {
      setAvatarBusy(false)
    }
  }

  const removeAvatar = async () => {
    setAvatarBusy(true)
    try {
      applyAvatar(await api.removeAvatar(), 'Đã xóa ảnh đại diện.')
    } catch (err) {
      toast.fromError(err)
    } finally {
      setAvatarBusy(false)
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex flex-col items-center gap-2">
          <Avatar user={{ displayName: displayName || user.username, avatarColor: color, avatarUrl }} size="xl" />
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = '' // picking the same file again still fires change
              if (file) void uploadAvatar(file)
            }}
          />
          <div className="flex gap-1">
            <Button type="button" size="sm" variant="secondary" loading={avatarBusy} onClick={() => fileInput.current?.click()}>
              {avatarUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}
            </Button>
            {avatarUrl && (
              <Button type="button" size="sm" variant="ghost" disabled={avatarBusy} onClick={() => void removeAvatar()}>
                Xóa ảnh
              </Button>
            )}
          </div>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-paper-100">{avatarUrl ? 'Màu nền ảnh đại diện' : 'Màu ảnh đại diện'}</legend>
          <div className="flex flex-wrap gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Chọn màu ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                style={{ backgroundColor: c }}
                className={cx('size-7 rounded-full ring-offset-2 ring-offset-ink-850 transition', color === c ? 'ring-2 ring-paper-50' : 'hover:scale-110')}
              />
            ))}
          </div>
        </fieldset>
      </div>
      <Input label="Tên hiển thị" maxLength={32} value={displayName} error={nameError} onChange={(e) => setDisplayName(e.target.value)} />
      <div className="space-y-1.5">
        <label htmlFor="profile-bio" className="block text-sm font-medium text-paper-100">
          Giới thiệu
        </label>
        <textarea
          id="profile-bio"
          rows={3}
          maxLength={200}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          className="w-full resize-none rounded-control border border-ink-600 bg-ink-900 px-3 py-2 text-paper-50 focus:border-brass-400 focus:outline-none"
        />
        <p className="text-right text-xs text-paper-400">{bio.length}/200</p>
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={busy} disabled={!dirty || !!nameError}>
          Lưu thay đổi
        </Button>
      </div>
    </form>
  )
}
