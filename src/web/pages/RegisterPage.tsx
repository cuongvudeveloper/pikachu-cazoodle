import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { errorMessage } from '../lib/errors'
import { safeNext } from '../lib/nav'
import { validatePassword, validateUsername } from '../lib/validation'
import { AuthShell } from '../components/AuthShell'
import { Button, Input, PasswordInput, useToast } from '../ui'

export function Component() {
  const { user, register, loading } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && user && !busy) return <Navigate to={next} replace />

  const errors = {
    username: validateUsername(username),
    password: validatePassword(password),
    confirm: confirm !== password ? 'Mật khẩu nhập lại chưa khớp.' : null,
  }
  const show = (k: keyof typeof errors) => (submitted || (k === 'username' ? username : k === 'password' ? password : confirm) ? errors[k] : null)

  const submit = async () => {
    setSubmitted(true)
    setServerError(null)
    if (errors.username || errors.password || errors.confirm) return
    setBusy(true)
    try {
      const u = await register({ username: username.trim(), password, displayName: displayName.trim() || undefined })
      toast.success(`Chào mừng ${u.displayName} đến với Cazoodle!`)
      navigate(next, { replace: true })
    } catch (err) {
      setServerError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title="Tạo tài khoản"
      subtitle="Chỉ mất vài giây để vào chơi."
      footer={
        <>
          Đã có tài khoản?{' '}
          <Link to={`/login${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-semibold text-brass-300 hover:underline">
            Đăng nhập
          </Link>
        </>
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Input
          label="Tên đăng nhập"
          autoComplete="username"
          autoFocus
          hint="Dài 3–24 ký tự: chữ, số; dấu _ . ' - chỉ được ở giữa."
          value={username}
          error={show('username')}
          onChange={(e) => setUsername(e.target.value)}
        />
        <Input
          label="Tên hiển thị (không bắt buộc)"
          maxLength={32}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <PasswordInput
          label="Mật khẩu"
          autoComplete="new-password"
          hint="6-128 ký tự."
          value={password}
          error={show('password')}
          onChange={(e) => setPassword(e.target.value)}
        />
        <PasswordInput
          label="Nhập lại mật khẩu"
          autoComplete="new-password"
          value={confirm}
          error={show('confirm')}
          onChange={(e) => setConfirm(e.target.value)}
        />
        {serverError && (
          <p role="alert" className="rounded-control bg-lacquer-600/15 px-3 py-2 text-sm text-lacquer-400">
            {serverError}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Đăng ký
        </Button>
      </form>
    </AuthShell>
  )
}
