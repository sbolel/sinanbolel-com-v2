/**
 * @module components/AppDrawerButton
 */
import { NavLink } from 'react-router'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'

type AppDrawerButtonProps = {
  icon?: React.ReactNode
  label: string
  to: string
}

/**
 * A single menu button in the list inside of the AppDrawer.
 * @param {AppDrawerButtonProps} props The input props for the component.
 * @param {[React.ReactNode]} props.icon The optional SVG icon to display next to the label.
 * @param {string} props.label The text label for menu button.
 * @param {string} props.to The URL path that the menu button should link to.
 * @returns {React.JSX.Element} The menu button list item.
 */
const AppDrawerButton: React.FC<AppDrawerButtonProps> = ({
  icon,
  label,
  to,
}): React.JSX.Element => (
  <ListItemButton
    component={NavLink}
    to={to}
    end
    aria-label={label}
    sx={{
      gap: 3,
      color: 'text.primary',
      borderInlineStart: '3px solid transparent',
      '&[aria-current="page"]': {
        borderInlineStartColor: 'primary.main',
        bgcolor: 'action.selected',
      },
      '&:focus-visible': { outline: '2px solid #051094', outlineOffset: -3 },
    }}
  >
    {icon && <ListItemIcon aria-hidden="true">{icon}</ListItemIcon>}
    <ListItemText primary={label} />
  </ListItemButton>
)

export default AppDrawerButton
