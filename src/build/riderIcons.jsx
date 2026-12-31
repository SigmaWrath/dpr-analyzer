import { AimOutlined, FireOutlined, PlusCircleOutlined, ReloadOutlined } from '@ant-design/icons'

const ICONS = { damage: FireOutlined, reroll: ReloadOutlined, bonus: PlusCircleOutlined, autohit: AimOutlined }

export default function RiderIcon({ effect }) {
  const Icon = ICONS[effect]
  return <Icon />
}
