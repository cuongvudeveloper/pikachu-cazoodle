import { useState } from 'react'
import type { MemberRole, RoomMember, RoomResponse, RoomView } from '../../../shared/api'
import { durationsFor, type GameMeta, type GameSettings } from '../../../shared/games/types'
import { api } from '../../lib/api'
import { cx } from '../../lib/cx'
import { formatMinutes } from '../../lib/format'
import { getRoomPermissions } from '../../lib/room'
import { validateRoomName } from '../../lib/validation'
import { Badge, Button, Card, CardTitle, ConfirmDialog, hasErrors, Input, Select, SettingsForm, Tabs, Tooltip, useToast, validateSettings } from '../../ui'
import { LockIcon, UsersIcon } from '../../ui/icons'
import { WEB_GAMES } from '../../games'
import { MemberList } from './MemberList'

interface WaitingViewProps {
  room: RoomView
  meta: GameMeta | undefined
  myUserId: number | null
  onUpdate: (res: RoomResponse) => void
  /** Visitors: request to join (opens the password dialog when needed). */
  onJoin: (asSpectator: boolean) => void
  joining?: boolean
}

function formatSetting(meta: GameMeta, key: string, value: GameSettings[string] | undefined): string {
  const f = meta.fields.find((x) => x.key === key)
  if (!f || value === undefined) return String(value ?? '-')
  if (f.type === 'boolean') return value ? 'Bật' : 'Tắt'
  if (f.type === 'select') return f.options.find((o) => o.value === value)?.label ?? String(value)
  return String(value)
}

/** Waiting room: members, my role/choice, owner controls (settings, kick, start) or a visitor preview. */
export function WaitingView({ room, meta, myUserId, onUpdate, onJoin, joining }: WaitingViewProps) {
  const toast = useToast()
  const perm = getRoomPermissions(room, meta, myUserId)
  const [busy, setBusy] = useState<string | null>(null)
  const [kicking, setKicking] = useState<RoomMember | null>(null)
  const [draft, setDraft] = useState<{ settings?: GameSettings; duration?: string; name?: string } | null>(null)
  // Option shown in the large preview while the pointer or focus is on it (else the current choice).
  const [previewId, setPreviewId] = useState<string | null>(null)

  const run = async (key: string, fn: () => Promise<RoomResponse>, ok?: string): Promise<boolean> => {
    setBusy(key)
    try {
      onUpdate(await fn())
      if (ok) toast.success(ok)
      return true
    } catch (err) {
      toast.fromError(err)
      return false
    } finally {
      setBusy(null)
    }
  }

  const me = room.me
  const choiceCfg = meta?.memberChoice
  const ChoicePreview = WEB_GAMES[room.gameId]?.ChoicePreview
  const mine = room.members.find((m) => m.user.id === myUserId)
  const myChoice = mine?.choice ?? null
  const myReady = mine?.ready ?? false
  const previewOption = choiceCfg?.options.find((o) => o.id === (previewId ?? myChoice)) ?? null
  const settings = draft?.settings ?? room.settings
  const duration = draft?.duration ?? String(room.durationMinutes)
  const name = draft?.name ?? room.name
  const nameError = validateRoomName(name)
  const settingsInvalid = meta ? hasErrors(validateSettings(meta.fields, settings)) : false
  const dirty = draft !== null && (draft.settings !== undefined || draft.duration !== undefined || draft.name !== undefined)

  const saveSettings = async () => {
    if (!dirty || settingsInvalid || nameError) return
    const ok = await run(
      'settings',
      () =>
        api.updateSettings(room.id, {
          settings: draft?.settings,
          durationMinutes: draft?.duration !== undefined ? Number(draft.duration) : undefined,
          name: draft?.name !== undefined ? draft.name.trim() : undefined,
        }),
      'Đã lưu cài đặt phòng.',
    )
    if (ok) setDraft(null)
  }

  const copyInvite = async () => {
    const url = `${window.location.origin}/rooms/${room.id}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Đã sao chép liên kết mời.')
    } catch {
      toast.info(`Liên kết mời: ${url}`)
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <Card>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <UsersIcon size={20} className="text-brass-400" /> Thành viên
              <span className="text-sm font-normal text-paper-400">
                {perm.playerCount}/{meta?.maxPlayers ?? '?'} người chơi
                {perm.spectatorCount > 0 ? `, ${perm.spectatorCount} người xem` : ''}
              </span>
            </CardTitle>
            <Button variant="secondary" size="sm" onClick={() => void copyInvite()}>
              Sao chép liên kết mời
            </Button>
          </div>
          <MemberList room={room} meta={meta} myUserId={myUserId} canKick={perm.canKick} onKick={setKicking} />
        </Card>

        <div className="space-y-6">
          {!perm.isMember ? (
            <Card raised className="space-y-3">
              <CardTitle>Vào phòng này</CardTitle>
              <p className="text-sm text-paper-300">
                {room.status === 'playing' ? 'Trận đang diễn ra, bạn có thể vào xem. ' : 'Bạn đang xem trước phòng. '}{room.hasPassword && (
                  <span className="inline-flex items-center gap-1 text-paper-200"><LockIcon size={14} /> Phòng có mật khẩu.</span>
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                {room.status === 'waiting' && (
                  <Button onClick={() => onJoin(false)} loading={joining} disabled={perm.seatsLeft === 0}>
                    {perm.seatsLeft === 0 ? 'Phòng đã đầy' : 'Vào chơi'}
                  </Button>
                )}
                <Button variant="secondary" onClick={() => onJoin(true)} disabled={joining}>
                  Vào xem
                </Button>
              </div>
            </Card>
          ) : (
            <Card className="space-y-5">
              <div>
                <h3 className="mb-2 text-sm font-medium text-paper-100">Vai trò của bạn</h3>
                <Tabs<MemberRole>
                  label="Vai trò của bạn"
                  disabled={busy === 'role'}
                  value={me?.role ?? 'player'}
                  onChange={(role) => void run('role', () => api.setRole(room.id, { role }))}
                  items={[
                    { value: 'player', label: 'Người chơi' },
                    { value: 'spectator', label: 'Người xem' },
                  ]}
                />
                {me?.role === 'spectator' && !perm.canSwitchToPlayer && (
                  <p className="mt-2 text-xs text-paper-400">Phòng đã đủ người chơi nên bạn chưa thể chuyển sang chơi.</p>
                )}
              </div>

              {choiceCfg && me?.role === 'player' && (
                <fieldset>
                  <legend className="text-sm font-medium text-paper-100">{choiceCfg.label}</legend>
                  {choiceCfg.help && <p className="mb-2 text-xs text-paper-400">{choiceCfg.help}</p>}
                  <div className="mt-2 overflow-hidden rounded-card border border-ink-600 bg-[radial-gradient(ellipse_at_50%_35%,#3a2a20_0%,#120d0a_75%)]">
                    <div className="h-64 sm:h-72" aria-hidden="true">
                      {previewOption ? (
                        ChoicePreview ? (
                          <ChoicePreview id={previewOption.id} label={previewOption.label} color={previewOption.color ?? '#b3ad9d'} />
                        ) : (
                          <div className="grid h-full place-items-center">
                            <span className="grid size-28 place-items-center rounded-full text-3xl font-bold text-ink-950" style={{ backgroundColor: previewOption.color ?? '#b3ad9d' }}>
                              {previewOption.badge}
                            </span>
                          </div>
                        )
                      ) : (
                        <p className="grid h-full place-items-center px-6 text-center text-sm text-paper-400">Di chuột qua hoặc chọn một nhân vật để xem trước.</p>
                      )}
                    </div>
                    {previewOption && (
                      <p className="border-t border-ink-700 px-3 py-2 text-center text-sm font-medium text-paper-50" aria-live="polite">
                        {previewOption.label}
                        {previewOption.id === myChoice && <span className="ml-2 text-xs font-normal text-brass-300">(đã chọn)</span>}
                      </p>
                    )}
                  </div>
                  <div className="mt-2 grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3" onPointerLeave={() => setPreviewId(null)}>
                    {choiceCfg.options.map((o) => {
                      const mine = myChoice === o.id
                      const taken = perm.takenChoices.has(o.id)
                      return (
                        <button
                          key={o.id}
                          type="button"
                          aria-pressed={mine}
                          disabled={taken || busy === 'choice'}
                          title={taken ? 'Đã có người chọn' : o.label}
                          onPointerEnter={() => setPreviewId(o.id)}
                          onFocus={() => setPreviewId(o.id)}
                          onBlur={() => setPreviewId(null)}
                          onClick={() => void run('choice', () => api.setChoice(room.id, { choice: mine ? null : o.id }))}
                          className={cx(
                            'flex items-center gap-2 rounded-control border px-3 py-2 text-left text-sm transition',
                            mine ? 'border-brass-400 bg-brass-400/15 text-paper-50' : 'border-ink-600 bg-ink-900 text-paper-200 hover:border-ink-500',
                            taken && 'cursor-not-allowed opacity-40',
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-bold text-ink-950"
                            style={{ backgroundColor: o.color ?? '#b3ad9d' }}
                          >
                            {o.badge}
                          </span>
                          <span className="min-w-0 truncate">{o.label}</span>
                          {taken && <span className="sr-only">(đã có người chọn)</span>}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              )}
            </Card>
          )}

          {meta && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Luật phòng</CardTitle>
                {!perm.canEditSettings && <Badge tone="neutral">Chỉ chủ phòng được chỉnh</Badge>}
              </div>
              {perm.canEditSettings ? (
                <div className="space-y-4" data-testid="owner-settings">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Tên phòng"
                      maxLength={40}
                      value={name}
                      error={nameError}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                    <Select
                      label="Thời lượng trận"
                      value={duration}
                      onChange={(e) => setDraft({ ...draft, duration: e.target.value })}
                      options={durationsFor(meta).map((d) => ({ value: String(d), label: formatMinutes(d) }))}
                    />
                  </div>
                  <SettingsForm fields={meta.fields} values={settings} onChange={(s) => setDraft({ ...draft, settings: s })} previews={WEB_GAMES[room.gameId]?.settingPreviews} />
                  <div className="flex justify-end gap-2">
                    {dirty && (
                      <Button variant="ghost" onClick={() => setDraft(null)}>
                        Hoàn tác
                      </Button>
                    )}
                    <Button variant="secondary" disabled={!dirty || settingsInvalid || !!nameError} loading={busy === 'settings'} onClick={() => void saveSettings()}>
                      Lưu cài đặt
                    </Button>
                  </div>
                </div>
              ) : (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <dt className="text-paper-400">Thời lượng</dt>
                  <dd className="text-paper-50">{formatMinutes(room.durationMinutes)}</dd>
                  {meta.fields.map((f) => (
                    <div key={f.key} className="contents">
                      <dt className="text-paper-400">{f.label}</dt>
                      <dd className="text-paper-50">{formatSetting(meta, f.key, room.settings[f.key])}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </Card>
          )}

          {perm.isMember && (
            <Card raised className="space-y-3">
              {perm.isOwner ? (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <Tooltip text={perm.startHint ?? 'Bắt đầu trận'}>
                      <Button
                        size="lg"
                        disabled={!perm.canStart || dirty}
                        loading={busy === 'start'}
                        onClick={() => void run('start', () => api.start(room.id))}
                      >
                        Bắt đầu trận
                      </Button>
                    </Tooltip>
                    {perm.startHint && <p className="text-sm text-amber-400">{perm.startHint}</p>}
                    {dirty && !perm.startHint && <p className="text-sm text-amber-400">Hãy lưu cài đặt trước khi bắt đầu.</p>}
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  {me?.role === 'player' && (
                    <Button
                      size="lg"
                      variant={myReady ? 'secondary' : 'primary'}
                      aria-pressed={myReady}
                      loading={busy === 'ready'}
                      onClick={() => void run('ready', () => api.setReady(room.id, { ready: !myReady }))}
                    >
                      {myReady ? 'Hủy sẵn sàng' : 'Sẵn sàng'}
                    </Button>
                  )}
                  <p className="text-sm text-paper-200">
                    <span className="mr-2 inline-block size-2 animate-pulse-dot rounded-full bg-jade-400" />
                    {me?.role === 'player' && !myReady
                      ? 'Bấm "Sẵn sàng" để chủ phòng có thể bắt đầu trận.'
                      : perm.notReadyCount > 0
                        ? `Đang chờ ${perm.notReadyCount} người chơi sẵn sàng…`
                        : 'Đang chờ chủ phòng bắt đầu trận…'}
                  </p>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={kicking !== null}
        title="Mời người chơi ra khỏi phòng?"
        description={kicking ? `${kicking.user.displayName} sẽ bị mời ra khỏi phòng.` : undefined}
        confirmLabel="Mời ra"
        loading={busy === 'kick'}
        onClose={() => setKicking(null)}
        onConfirm={() => {
          if (!kicking) return
          void run('kick', () => api.kick(room.id, { userId: kicking.user.id }), `Đã mời ${kicking.user.displayName} ra khỏi phòng.`).then(() => setKicking(null))
        }}
      />
    </div>
  )
}
