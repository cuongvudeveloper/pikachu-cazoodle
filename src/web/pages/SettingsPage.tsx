import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { validatePassword } from '../lib/validation'
import { ProfileForm } from '../components/ProfileForm'
import { Button, Card, CardTitle, ConfirmDialog, PageHeader, PasswordInput, Skeleton, useToast } from '../ui'

function PasswordCard() {
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const errors = {
    current: current ? null : 'Bạn chưa nhập mật khẩu hiện tại.',
    next: validatePassword(next),
    confirm: confirm === next ? null : 'Mật khẩu nhập lại chưa khớp.',
  }
  const submit = async () => {
    setSubmitted(true)
    if (errors.current || errors.next || errors.confirm) return
    setBusy(true)
    try {
      await api.changePassword({ currentPassword: current, newPassword: next })
      toast.success('Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.')
      setCurrent('')
      setNext('')
      setConfirm('')
      setSubmitted(false)
    } catch (err) {
      toast.fromError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardTitle className="mb-4">Đổi mật khẩu</CardTitle>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <PasswordInput label="Mật khẩu hiện tại" autoComplete="current-password" value={current} error={submitted ? errors.current : null} onChange={(e) => setCurrent(e.target.value)} />
        <PasswordInput label="Mật khẩu mới" autoComplete="new-password" hint="6-128 ký tự." value={next} error={submitted ? errors.next : null} onChange={(e) => setNext(e.target.value)} />
        <PasswordInput label="Nhập lại mật khẩu mới" autoComplete="new-password" value={confirm} error={submitted ? errors.confirm : null} onChange={(e) => setConfirm(e.target.value)} />
        <div className="flex justify-end">
          <Button type="submit" loading={busy}>
            Đổi mật khẩu
          </Button>
        </div>
      </form>
    </Card>
  )
}

function DeleteCard() {
  const toast = useToast()
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const confirm = async () => {
    if (!password) {
      setError('Bạn cần nhập mật khẩu để xác nhận.')
      return
    }
    setBusy(true)
    try {
      await api.deleteAccount({ password })
      setUser(null)
      toast.info('Đã xóa tài khoản.')
      navigate('/', { replace: true })
    } catch (err) {
      toast.fromError(err)
      setBusy(false)
    }
  }
  return (
    <Card className="border-lacquer-500/30">
      <CardTitle className="mb-1 text-lacquer-400">Xóa tài khoản</CardTitle>
      <p className="mb-4 text-sm text-paper-300">Bạn sẽ không thể hoàn tác. Hồ sơ và thành tích của bạn sẽ bị xóa.</p>
      <Button variant="danger" onClick={() => { setPassword(''); setError(null); setOpen(true) }}>
        Xóa tài khoản của tôi
      </Button>
      <ConfirmDialog
        open={open}
        title="Xóa tài khoản vĩnh viễn?"
        description="Nhập mật khẩu để xác nhận. Bạn sẽ không thể khôi phục tài khoản."
        confirmLabel="Xóa vĩnh viễn"
        loading={busy}
        onConfirm={() => void confirm()}
        onClose={() => setOpen(false)}
      >
        <PasswordInput label="Mật khẩu" data-autofocus autoComplete="current-password" value={password} error={error} onChange={(e) => setPassword(e.target.value)} />
      </ConfirmDialog>
    </Card>
  )
}

export function Component() {
  const { user, loading } = useAuth()
  if (loading) return <div className="mx-auto max-w-2xl space-y-4 px-4 py-8"><Skeleton className="h-64" /></div>
  if (!user) return <Navigate to="/login?next=%2Fsettings" replace />
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <PageHeader eyebrow="Tài khoản" title="Cài đặt" description={`Bạn đang đăng nhập với tên @${user.username}.`} />
      <Card>
        <CardTitle className="mb-4">Hồ sơ</CardTitle>
        <ProfileForm user={user} />
      </Card>
      <PasswordCard />
      <DeleteCard />
    </div>
  )
}
