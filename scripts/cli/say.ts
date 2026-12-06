export function say(msg: string): void {
  console.log(`jobvault  ${msg}`)
}

export function die(msg: string): never {
  console.error(`jobvault  ${msg}`)
  process.exit(1)
}
