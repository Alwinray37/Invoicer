// Takes the place of `@clerk/react` in browser tests. No code is ever right.
const fine = async () => ({ error: null })
const wrong = async () => ({ error: { errors: [{ code: 'form_code_incorrect' }] } })
const signIn = {
  status: 'needs_first_factor', isTransferable: false, create: fine, sso: fine, finalize: fine, reset() {},
  emailCode: { sendCode: fine, verifyCode: wrong },
}
export const ClerkProvider = ({ children }) => children
export const useAuth = () => ({ isLoaded: true, isSignedIn: false })
export const useClerk = () => ({ signOut: () => window.location.assign('/auth') })
export const useSignIn = () => ({ signIn })
export const useSignUp = () => ({ signUp: {} })
export const SignIn = () => null
export const SignUp = () => null
export const HandleSSOCallback = () => null
