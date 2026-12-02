import { describe, expect, it } from 'vitest'
import { parseLudoSettings } from '../../src/shared/games/ludo/settings'
import { ludoControls, ludoRules } from '../../src/web/games/ludo/RulesModal'

const text = (rows: ReadonlyArray<string | readonly [string, string]>) => rows.map((r) => (typeof r === 'string' ? r : r.join(' '))).join('\n')

describe('Ludo in-room guide follows the room settings', () => {
  it('describes the default rules', () => {
    const s = parseLudoSettings({})
    const rules = text(ludoRules(s))
    expect(rules).toContain('4 ngựa trong chuồng')
    expect(rules).toContain('Phải gieo được 6')
    expect(rules).toContain('gieo 1 xúc xắc')
    expect(rules).toContain('Lên chuồng đúng số')
    expect(rules).toContain('Không được vượt qua')
    expect(rules).toContain('Khi xuất chuồng, bạn đá luôn')
    expect(rules).toContain('Không được đi lùi')
    expect(rules).toContain('Gieo 6 được gieo thêm')
    expect(rules).toContain('45 giây')
    expect(rules).not.toContain('Không đi')
    const controls = text(ludoControls(s))
    expect(controls).not.toContain('phím P')
    expect(controls).toContain('máy tự đi giúp')
  })

  it('switches every sentence when the options change', () => {
    const s = parseLudoSettings({
      exit: '1-6',
      jump: true,
      home: 'free',
      dice: '2',
      reverse: 'capture',
      captureOnStart: false,
      allowPass: true,
      startWithHorse: true,
      turnSeconds: 30,
    })
    const rules = text(ludoRules(s))
    expect(rules).toContain('1 ngựa đứng sẵn ở cửa')
    expect(rules).toContain('Gieo được 1 hoặc 6')
    expect(rules).toContain('gieo 2 xúc xắc')
    expect(rules).toContain('Đổ đôi 6')
    expect(rules).toContain('Lên chuồng theo số gieo')
    expect(rules).toContain('Được nhảy qua')
    expect(rules).toContain('sẽ chặn')
    expect(rules).toContain('chỉ khi lùi để đá')
    expect(rules).toContain('Đổ đôi được gieo thêm')
    expect(rules).toContain('Không đi')
    expect(rules).toContain('30 giây')
    const controls = text(ludoControls(s))
    expect(controls).toContain('phím P')
    expect(controls).toContain('Máy không tự đi giúp')
    expect(controls).toContain('Mỗi xúc xắc là một nước riêng')
  })
})
