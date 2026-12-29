// Whisper sometimes writes a spoken “forty” as “4T”, which would then be priced as 4 pages.
export const spokenTens=text=>text.replace(/\b([2-9])\s?T(?:Y|y)?\b(?!\s*(?:shirts?|bytes?)\b)/g,'$10')
