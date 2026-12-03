/**
 * @module layouts/AppLayout/AppDrawerButtonList
 */
import { useMemo } from 'react'
import DashboardIcon from '@mui/icons-material/Dashboard'
import ListItem from '@mui/material/ListItem'
import AppDrawerButton from '@/components/AppDrawerButton'
import { RouteIds, RouteNames, Routes } from '@/router/constants'

const AppDrawerButtonList: React.FC = (): React.JSX.Element => {
  const items = useMemo(
    () => [
      {
        icon: <DashboardIcon />,
        id: RouteIds.DASHBOARD,
        label: RouteNames.DASHBOARD,
        to: Routes.DASHBOARD,
      },
    ],
    []
  )

  return (
    <>
      {items.map(({ icon, id, label, to }) => (
        <ListItem key={id} disablePadding>
          <AppDrawerButton icon={icon} label={label} to={to} />
        </ListItem>
      ))}
    </>
  )
}

export default AppDrawerButtonList
