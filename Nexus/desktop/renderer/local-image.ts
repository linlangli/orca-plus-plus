export async function decodeLocalImage(file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 20 * 1024 * 1024
  ) {
    throw new Error('请选择 20 MB 以内的 PNG、JPEG 或 WebP 图片')
  }
  try {
    return await createImageBitmap(file)
  } catch {
    throw new Error('无法读取图片，请更换文件。')
  }
}
