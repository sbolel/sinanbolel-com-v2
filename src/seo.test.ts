import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { decode, encode } from 'jpeg-js'
import robotsParser from 'robots-parser'
import { homepage } from '../package.json'

const projectDirectory = join(__dirname, '..')
const buildDirectory = join(projectDirectory, 'dist')
const checkBuild = process.env.SEO_CHECK_DIST === '1'
const htmlDirectory = checkBuild ? buildDirectory : projectDirectory
const publicDirectory = checkBuild
  ? buildDirectory
  : join(projectDirectory, 'public')

const canonical = new URL('/', homepage).href
const socialImagePath = '/sinan-bolel-social.jpg'
const profileImagePath = '/sinan-bolel.png'
const resumePath = '/sinan-bolel-resume.pdf'
const indexablePaths = ['/', resumePath]
const socialImage = new URL(socialImagePath, canonical).href
const sitemapUrl = new URL('/sitemap.xml', canonical).href
const robotsUrl = new URL('/robots.txt', canonical).href

function readDocument() {
  const html = readFileSync(join(htmlDirectory, 'index.html'), 'utf8')
  return new DOMParser().parseFromString(html, 'text/html')
}

function attributeValues(
  head: HTMLElement,
  selector: string,
  attribute: string
) {
  return Array.from(head.querySelectorAll(selector), (element) =>
    element.getAttribute(attribute)
  )
}

function blockedCrawlRequests(content: string) {
  const robots = robotsParser(robotsUrl, content)
  return indexablePaths.flatMap((path) =>
    ['*', 'Googlebot', 'Bingbot']
      .filter(
        (crawler) => !robots.isAllowed(new URL(path, canonical).href, crawler)
      )
      .map((crawler) => ({ path, crawler }))
  )
}

function indexingExclusions(html: Document) {
  const tags = html.querySelectorAll<HTMLMetaElement>(
    'meta[name="robots" i], meta[name="googlebot" i], meta[name="bingbot" i]'
  )
  return Array.from(tags, ({ name, content }) => ({ name, content })).filter(
    ({ content }) =>
      content
        .split(',')
        .some((directive) => /^(?:noindex|none)$/i.test(directive.trim()))
  )
}

function expectJpegToMatchOpenGraph(head: HTMLElement, jpeg: Uint8Array) {
  const { width, height } = decode(jpeg, { tolerantDecoding: false })
  expect({ width: String(width), height: String(height) }).toEqual({
    width: head
      .querySelector('meta[property="og:image:width"]')
      ?.getAttribute('content'),
    height: head
      .querySelector('meta[property="og:image:height"]')
      ?.getAttribute('content'),
  })
}

describe('SEO artifacts', () => {
  test('publishes one canonical homepage URL in the initial HTML', () => {
    expect(
      attributeValues(readDocument().head, 'link[rel~="canonical" i]', 'href')
    ).toEqual([canonical])
  })

  test('publishes matching Open Graph and X cards with an absolute image URL', () => {
    const { head } = readDocument()
    const titles = Array.from(head.querySelectorAll('title'), (element) =>
      element.textContent?.trim()
    )
    const descriptions = attributeValues(
      head,
      'meta[name="description"]',
      'content'
    )
    expect(titles).toEqual([expect.stringMatching(/\S/)])
    expect(descriptions).toEqual([expect.stringMatching(/\S/)])

    const imageAlt = 'Portrait of Sinan Bolel'
    const openGraph = {
      'og:type': 'website',
      'og:site_name': 'Sinan Bolel',
      'og:url': canonical,
      'og:title': titles[0],
      'og:description': descriptions[0],
      'og:image': socialImage,
      'og:image:type': 'image/jpeg',
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:image:alt': imageAlt,
    }
    const xCard = {
      'twitter:card': 'summary_large_image',
      'twitter:title': titles[0],
      'twitter:description': descriptions[0],
      'twitter:image': socialImage,
      'twitter:image:alt': imageAlt,
    }

    for (const [property, expected] of Object.entries(openGraph)) {
      const values = attributeValues(
        head,
        `meta[property="${property}"]`,
        'content'
      )
      expect({ property, values }).toEqual({ property, values: [expected] })
    }
    for (const [name, expected] of Object.entries(xCard)) {
      const values = attributeValues(head, `meta[name="${name}"]`, 'content')
      expect({ name, values }).toEqual({ name, values: [expected] })
    }
  })

  test('publishes one Person JSON-LD block with public profile URLs', () => {
    const blocks = readDocument().head.querySelectorAll(
      'script[type="application/ld+json"]'
    )
    expect(blocks).toHaveLength(1)
    expect(JSON.parse(blocks[0].textContent ?? '')).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'Person',
      '@id': new URL('#person', canonical).href,
      name: 'Sinan Bolel',
      url: canonical,
      image: new URL(profileImagePath, canonical).href,
      sameAs: [
        'https://github.com/sbolel',
        'https://www.linkedin.com/in/sinanbolel/',
        'https://stackoverflow.com/users/1526037/sbolel',
      ],
    })
  })

  test('ships the public résumé and profile image as files', () => {
    for (const path of [resumePath, profileImagePath]) {
      const file = statSync(join(publicDirectory, path.slice(1)))
      expect(file.isFile()).toBe(true)
      expect(file.size).toBeGreaterThan(0)
    }
  })

  test('ships a JPEG whose dimensions match the Open Graph metadata', () => {
    const jpeg = readFileSync(join(publicDirectory, socialImagePath.slice(1)))
    expectJpegToMatchOpenGraph(readDocument().head, jpeg)
  })

  test('rejects invalid JPEG bytes', () => {
    expect(() =>
      expectJpegToMatchOpenGraph(readDocument().head, Buffer.from([1, 2, 3, 4]))
    ).toThrow(/SOI not found/)
  })

  test('rejects a valid JPEG of the wrong dimensions', () => {
    const data = Buffer.alloc(2 * 3 * 4, 255)
    const jpeg = encode({ data, width: 2, height: 3 }, 80).data

    expect(() => expectJpegToMatchOpenGraph(readDocument().head, jpeg)).toThrow(
      /width/
    )
  })

  test('lists exactly the canonical indexable URLs in a valid sitemap', () => {
    const sitemap = readFileSync(join(publicDirectory, 'sitemap.xml'), 'utf8')
    const xml = new DOMParser().parseFromString(sitemap, 'application/xml')
    const namespace = 'http://www.sitemaps.org/schemas/sitemap/0.9'
    expect(xml.querySelector('parsererror')).toBeNull()
    expect(xml.documentElement.localName).toBe('urlset')
    expect(xml.documentElement.namespaceURI).toBe(namespace)

    const urls = Array.from(xml.documentElement.children, (entry) => {
      expect(entry.localName).toBe('url')
      expect(entry.namespaceURI).toBe(namespace)
      const locations = Array.from(entry.children).filter(
        (element) =>
          element.localName === 'loc' && element.namespaceURI === namespace
      )
      expect(locations).toHaveLength(1)
      return locations[0].textContent?.trim()
    })
    expect(urls.sort()).toEqual(
      indexablePaths.map((path) => new URL(path, canonical).href).sort()
    )
  })

  test('advertises the canonical sitemap URL in robots.txt', () => {
    const robots = readFileSync(join(publicDirectory, 'robots.txt'), 'utf8')
    const advertisedSitemaps = robots
      .split(/\r?\n/)
      .filter((line) => /^\s*Sitemap\s*:/i.test(line))
      .map((line) =>
        line
          .replace(/^\s*Sitemap\s*:/i, '')
          .split('#')[0]
          .trim()
      )

    expect(advertisedSitemaps).toEqual([sitemapUrl])
  })

  test('allows crawlers to fetch both sitemap URLs', () => {
    const robots = readFileSync(join(publicDirectory, 'robots.txt'), 'utf8')
    expect(blockedCrawlRequests(robots)).toEqual([])
  })

  test('detects a wildcard robots policy that blocks the homepage and résumé', () => {
    expect(blockedCrawlRequests('User-agent: *\nDisallow: /')).toEqual(
      expect.arrayContaining([
        { path: '/', crawler: 'Googlebot' },
        { path: resumePath, crawler: 'Googlebot' },
      ])
    )
  })

  test('keeps the homepage eligible for indexing in its initial HTML', () => {
    expect(indexingExclusions(readDocument())).toEqual([])
  })

  test.each([
    ['robots', 'noindex, follow'],
    ['Googlebot', 'nofollow, NOINDEX'],
    ['bingbot', 'none'],
  ])('detects an indexing exclusion in a %s meta tag', (name, content) => {
    const html = readDocument()
    const tag = html.createElement('meta')
    tag.name = name
    tag.content = content
    html.head.append(tag)

    expect(indexingExclusions(html)).toContainEqual({ name, content })
  })
})
