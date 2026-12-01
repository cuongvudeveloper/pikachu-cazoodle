const GROUPS: Array<{ title: string; items: string[] }> = [
  { title: 'Cảm xúc', items: ['😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎', '🤩', '🥳', '😜', '🤪', '🤔', '😏', '😴', '😭', '😡', '🥺', '😱', '🤯', '🙄', '😅', '😇', '🤗'] },
  { title: 'Cử chỉ', items: ['👍', '👎', '👏', '🙌', '🙏', '💪', '👋', '🤝', '✌️', '🤞', '👀', '💯', '🔥', '⚡', '✨', '🎉', '🎮', '🏆', '🥇', '🥈', '🥉', '⏱️'] },
  { title: 'Trái tim', items: ['❤️', '💔', '💖', '💙', '💚', '💛', '🧡', '💜', '🖤'] },
  { title: 'Con vật', items: ['🐱', '🐶', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐸', '🐵', '🦄', '🐧'] },
  { title: 'Đồ ăn', items: ['🍎', '🍕', '🍔', '🍟', '🍜', '🍣', '🍰', '🍩', '🍺', '☕'] },
]

/** Emoji grid; the panel stays open so several can be picked in a row. */
export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <div role="group" aria-label="Chọn biểu tượng cảm xúc" className="max-h-48 overflow-y-auto rounded-card border border-ink-700 bg-ink-900 p-2">
      {GROUPS.map((g) => (
        <div key={g.title} className="mb-1">
          <p className="px-1 text-xs text-paper-400">{g.title}</p>
          <div className="flex flex-wrap">
            {g.items.map((e) => (
              <button
                key={e}
                type="button"
                aria-label={e}
                // Keep focus (and the caret) in the input.
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => onPick(e)}
                className="grid size-8 place-items-center rounded-control text-lg hover:bg-ink-700"
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
