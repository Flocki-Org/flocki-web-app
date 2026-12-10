export function songTitle(song: { name: string; secondaryName?: string | null }): string {
  const secondaryName = song.secondaryName?.trim()
  return secondaryName ? `${song.name} (${secondaryName})` : song.name
}
