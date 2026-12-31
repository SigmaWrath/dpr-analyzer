import {
  AimOutlined, ArrowDownOutlined, DatabaseOutlined, DoubleRightOutlined, FireOutlined, PlusCircleOutlined, ReloadOutlined, SafetyOutlined,
} from '@ant-design/icons'

const ICONS = {
  damage: FireOutlined,
  reroll: ReloadOutlined,
  bonus: PlusCircleOutlined,
  autohit: AimOutlined,
  next: DoubleRightOutlined,
  prone: ArrowDownOutlined,
  save: SafetyOutlined,
  pool: DatabaseOutlined,
}

export default function RiderIcon({ type }) {
  const Icon = ICONS[type]
  return <Icon />
}
