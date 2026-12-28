import sharp from 'sharp'
import fs from 'fs'
import path from 'path'

const wordmarkPath = path.join(
  process.cwd(),
  'public',
  'brand',
  'youngo-hub-logo.png',
)
const outputDir = path.join(process.cwd(), 'public', 'icons')
const screenshotDir = path.join(process.cwd(), 'public', 'screenshots')
const paper = { r: 255, g: 255, b: 255, alpha: 1 }

const sizes = [70, 72, 96, 128, 144, 150, 152, 192, 310, 384, 512]

async function trimmedWordmark() {
  return sharp(wordmarkPath).trim().png().toBuffer()
}

async function plate(size, widthRatio) {
  const source = await trimmedWordmark()
  const meta = await sharp(source).metadata()
  const logoWidth = Math.round(size * widthRatio)
  const logoHeight = Math.max(
    1,
    Math.round((logoWidth * meta.height) / meta.width),
  )
  const logo = await sharp(source)
    .resize(logoWidth, logoHeight)
    .png()
    .toBuffer()
  return sharp({
    create: { width: size, height: size, channels: 4, background: paper },
  })
    .composite([
      {
        input: logo,
        left: Math.round((size - logoWidth) / 2),
        top: Math.round((size - logoHeight) / 2),
      },
    ])
    .png()
    .toBuffer()
}

async function shareCard() {
  const width = 1200
  const height = 630
  await stampWordmark(
    width,
    height,
    path.join(process.cwd(), 'public', 'brand', 'og.png'),
  )
  console.log('Generated: public/brand/og.png')
}

async function stampWordmark(width, height, filePath) {
  const source = await trimmedWordmark()
  const mark = await sharp(source).metadata()
  let logoWidth = Math.round(width * 0.72)
  let logoHeight = Math.round((logoWidth * mark.height) / mark.width)
  const maxHeight = Math.round(height * 0.42)
  if (logoHeight > maxHeight) {
    logoHeight = maxHeight
    logoWidth = Math.round((logoHeight * mark.width) / mark.height)
  }
  const logo = await sharp(source)
    .resize(logoWidth, logoHeight)
    .png()
    .toBuffer()
  await sharp({
    create: { width, height, channels: 4, background: paper },
  })
    .composite([
      {
        input: logo,
        left: Math.round((width - logoWidth) / 2),
        top: Math.round((height - logoHeight) / 2),
      },
    ])
    .png()
    .toFile(filePath)
}

async function replaceScreenshots() {
  const files = fs
    .readdirSync(screenshotDir)
    .filter((name) => name.endsWith('.png'))
  for (const name of files) {
    const filePath = path.join(screenshotDir, name)
    const meta = await sharp(filePath).metadata()
    await stampWordmark(meta.width, meta.height, filePath)
    console.log(`Replaced: screenshots/${name}`)
  }
}

async function generateIcons() {
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true })
  }

  const master = await plate(1024, 0.9)
  await sharp(master)
    .png()
    .toFile(
      path.join(process.cwd(), 'public', 'brand', 'youngo-hub-app-icon.png'),
    )
  console.log('Generated: public/brand/youngo-hub-app-icon.png')

  for (const size of sizes) {
    const outputPath = path.join(outputDir, `icon-${size}.png`)
    await sharp(master).resize(size, size).png().toFile(outputPath)
    console.log(`Generated: icon-${size}.png`)
  }

  await sharp(master)
    .resize(180, 180)
    .png()
    .toFile(path.join(outputDir, 'apple-touch-icon.png'))
  console.log('Generated: apple-touch-icon.png')

  await sharp(master)
    .resize(32, 32)
    .png()
    .toFile(path.join(outputDir, 'favicon-32.png'))
  console.log('Generated: favicon-32.png')

  // Maskable icons are cropped to a circle. Keep the wordmark inside that circle.
  const maskable = await plate(512, 0.72)
  await sharp(maskable)
    .png()
    .toFile(path.join(outputDir, 'icon-maskable-512.png'))
  console.log('Generated: icon-maskable-512.png')

  await shareCard()
  await replaceScreenshots()
  console.log('\nAll icons generated from the YOUNGO Hub wordmark.')
}

generateIcons().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
