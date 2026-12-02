// Vietnamese sentences for Ludo log events.
import type { LudoEvent } from '../../../shared/games/ludo/types'

export function describeEvent(event: LudoEvent, nameOf: (username: string) => string): string {
  const who = nameOf(event.user)
  switch (event.type) {
    case 'roll':
      return `${who} gieo được ${event.values.join(' + ')}`
    case 'enter':
      return `${who} đưa ngựa ${event.horse + 1} ra khỏi chuồng`
    case 'move':
      return event.dir < 0
        ? `${who} lùi ngựa ${event.horse + 1} ${Math.max(0, event.from - event.to)} ô`
        : `${who} cho ngựa ${event.horse + 1} tiến ${Math.max(0, event.to - event.from)} ô`
    case 'capture':
      return `${who} đá ngựa của ${nameOf(event.victim)} về chuồng`
    case 'home':
      return `${who} đưa ngựa ${event.horse + 1} lên bậc ${event.step}`
    case 'extra':
      return `${who} được gieo thêm lượt`
    case 'pass':
      if (event.reason === 'no_move') return `${who} không có nước đi nên mất lượt`
      if (event.reason === 'skip') return `${who} chọn không đi`
      if (event.reason === 'extra_cap') return `${who} đã gieo thêm quá nhiều lần liền nên mất lượt`
      return `${who} hết giờ, máy đi thay`
    case 'win':
      return `${who} đưa cả 4 ngựa lên chuồng đích và thắng!`
    case 'dropped':
      return `${who} bị loại khỏi trận`
  }
}
