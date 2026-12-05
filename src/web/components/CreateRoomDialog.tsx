import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { durationsFor, type GameMeta, type GameSettings } from '../../shared/games/types'
import { defaultsFromFields } from '../../shared/games/settings'
import { WEB_GAMES } from '../games'
import { api } from '../lib/api'
import { formatMinutes } from '../lib/format'
import { validateRoomName, validateRoomPassword } from '../lib/validation'
import { Button, hasErrors, Input, Modal, PasswordInput, Select, SettingsForm, useToast, validateSettings } from '../ui'

/** Create-room form: name, optional password, duration and the game's own settings. */
export function CreateRoomDialog({ meta, open, onClose }: { meta: GameMeta; open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [duration, setDuration] = useState(String(meta.defaultDurationMinutes))
  const [settings, setSettings] = useState<GameSettings>(() => defaultsFromFields(meta.fields))
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)

  const nameError = validateRoomName(name)
  const pwError = validateRoomPassword(password)
  const settingsInvalid = hasErrors(validateSettings(meta.fields, settings))
  const invalid = !!nameError || !!pwError || settingsInvalid

  const submit = async () => {
    setSubmitted(true)
    if (invalid) return
    setBusy(true)
    try {
      const res = await api.createRoom({
        gameId: meta.id,
        name: name.trim(),
        password: password || undefined,
        durationMinutes: Number(duration),
        settings,
      })
      onClose()
      navigate(`/rooms/${res.room.id}`)
    } catch (err) {
      toast.fromError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Tạo phòng ${meta.name}`}
      description="Bạn sẽ là chủ phòng và có thể chỉnh luật chơi trước khi bắt đầu trận."
      size="lg"
      dismissible={!busy}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={busy}>
            Tạo phòng
          </Button>
        </>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Tên phòng"
            data-autofocus
            maxLength={40}
            placeholder="Ví dụ: Kèo tối thứ sáu"
            value={name}
            error={submitted ? nameError : null}
            onChange={(e) => setName(e.target.value)}
          />
          <PasswordInput
            label="Mật khẩu (không bắt buộc)"
            autoComplete="new-password"
            hint="Để trống nếu muốn ai cũng vào được. Dài 6–64 ký tự."
            value={password}
            error={submitted || password ? pwError : null}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Select
            label="Thời lượng trận"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            options={durationsFor(meta).map((d) => ({ value: String(d), label: formatMinutes(d) }))}
          />
        </div>
        {meta.fields.length > 0 && (
          <fieldset className="space-y-3">
            <legend className="mb-1 font-display text-base font-semibold text-paper-50">Luật chơi</legend>
            <SettingsForm fields={meta.fields} values={settings} onChange={setSettings} previews={WEB_GAMES[meta.id]?.settingPreviews} />
          </fieldset>
        )}
      </form>
    </Modal>
  )
}
