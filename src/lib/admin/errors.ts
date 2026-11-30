export class UnknownUserError extends Error {
  constructor(id: number) {
    super(`No user with id ${id}`)
    this.name = 'UnknownUserError'
  }
}
