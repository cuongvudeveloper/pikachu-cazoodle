import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { errorMessage } from '../lib/errors'
import { safeNext } from '../lib/nav'
import { AuthShell } from '../components/AuthShell'
import { Button, Input, PasswordInput, useToast } from '../ui'

export function Component() {
  const { user, login, loading } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && user && !busy) return <Navigate to={next} replace />

  const submit = async () => {
    if (!username.trim() || !password) {
      setError('Bạn cần nhập cả tên đăng nhập và mật khẩu.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const u = await login({ username: username.trim(), password })
      toast.success(`Chào mừng trở lại, ${u.displayName}!`)
      navigate(next, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title="Đăng nhập"
      subtitle="Đăng nhập để tiếp tục chơi."
      footer={
        <>
          Chưa có tài khoản?{' '}
          <Link to={`/register${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-semibold text-brass-300 hover:underline">
            Đăng ký ngay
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
        <Input label="Tên đăng nhập" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
        <PasswordInput label="Mật khẩu" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && (
          <p role="alert" className="rounded-control bg-lacquer-600/15 px-3 py-2 text-sm text-lacquer-400">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Đăng nhập
        </Button>
      </form>
    </AuthShell>
  )
}
