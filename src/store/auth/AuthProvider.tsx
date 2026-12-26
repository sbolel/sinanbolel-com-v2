import { useEffect, useReducer } from 'react'
import { AuthActions } from '@/actions/actionTypes'
import AuthReducer from '@/store/auth/AuthReducer'
import type { AuthProviderProps } from '@/store/auth/types'
import { INITIAL_STATE } from '@/store/auth/constants'
import AuthDispatchContext from '@/store/auth/AuthDispatchContext'
import AuthStateContext from '@/store/auth/AuthStateContext'
import { getCognitoOptions } from '@/utils/configureCognito'
import getJWT from '@/utils/getJWT'

const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, dispatch] = useReducer(AuthReducer, INITIAL_STATE)

  useEffect(() => {
    if (!getCognitoOptions()) return

    let active = true
    void getJWT().then(
      (jwtToken) => {
        if (active)
          dispatch({ type: AuthActions.LOGIN_SUCCESS, payload: { jwtToken } })
      },
      (error: unknown) => {
        if (active && error instanceof Error) {
          dispatch({ type: AuthActions.LOGIN_FAILURE, error })
        }
      }
    )
    return () => {
      active = false
    }
  }, [])

  return (
    <AuthStateContext.Provider value={user}>
      <AuthDispatchContext.Provider value={dispatch}>
        {children}
      </AuthDispatchContext.Provider>
    </AuthStateContext.Provider>
  )
}

export default AuthProvider
