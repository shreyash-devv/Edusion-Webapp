import { jsxRenderer } from 'hono/jsx-renderer'
import { FAVICON } from './brand'

export const renderer = jsxRenderer(({ children, Layout, ...props }) => {
  const p = props as {
    title?: string
    description?: string
    css?: string[]
    js?: string[]
    bodyClass?: string
  }
  const title = p.title ?? 'Edusion — Turn hours of source material into the smallest useful knowledge'
  const description =
    p.description ??
    'Edusion turns PDFs, lectures, images, notes and YouTube into an expert knowledge brief — then flashcards, quizzes, reports, mind maps and grounded chat.'

  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <meta name="theme-color" content="#f4f5f7" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:type" content="website" />
        <link rel="icon" href={FAVICON} type="image/svg+xml" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
        <link rel="stylesheet" href="/static/base.css" />
        {(p.css ?? []).map((href) => (
          <link rel="stylesheet" href={href} />
        ))}
      </head>
      <body class={p.bodyClass ?? ''}>
        <a class="skip-link" href="#main">
          Skip to content
        </a>
        {children}
        <div class="cursor-ring" aria-hidden="true"></div>
        <div class="cursor-dot" aria-hidden="true"></div>
        {(p.js ?? []).map((src) => (
          <script src={src} defer></script>
        ))}
      </body>
    </html>
  )
})
