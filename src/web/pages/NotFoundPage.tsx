import { LinkButton } from '../ui'

export function NotFoundView({ title = 'Không tìm thấy trang', description = 'Trang này không tồn tại hoặc đã được chuyển đi chỗ khác.' }: { title?: string; description?: string }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-24 text-center">
      <p className="font-display text-8xl font-semibold text-brass-400/80" aria-hidden="true">
        404
      </p>
      <h1 className="font-display text-3xl font-semibold text-paper-50">{title}</h1>
      <p className="text-paper-300">{description}</p>
      <div className="flex gap-3">
        <LinkButton to="/">Về trang chủ</LinkButton>
        <LinkButton to="/lobby" variant="secondary">
          Vào sảnh
        </LinkButton>
      </div>
    </div>
  )
}

export function Component() {
  return <NotFoundView />
}
