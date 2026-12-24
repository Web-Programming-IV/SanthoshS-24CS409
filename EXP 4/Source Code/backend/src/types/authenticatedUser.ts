export interface AuthenticatedUser {
  uid: string
  email?: string
  emailVerified: boolean
}
