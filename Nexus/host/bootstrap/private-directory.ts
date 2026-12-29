import { lstatSync, mkdirSync } from 'node:fs'
export function privateDirectory(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 })
  if (!lstatSync(path).isDirectory()) {
    throw new Error('Nexus 数据目录不能是符号链接')
  }
  return path
}
