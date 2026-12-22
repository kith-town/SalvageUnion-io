/**
 * `value` as a JavaScript literal inside an inline `<script>`: JSON, with the
 * characters that could end the element or the line (`<`, `>`, U+2028,
 * U+2029) as escapes, which read back as themselves.
 */
export const scriptLiteral = (value: unknown): string =>
  JSON.stringify(value).replace(
    /[<>\u2028\u2029]/g,
    c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
  )
