# Local Hero Images

Place your licensed WebP, PNG, JPG, JPEG or AVIF character portraits here to override any source automatically:

- **Card size:** `public/heroes/<heroId>.webp` (recommended `640×800`, face near top 20%)
- **Thumbnail size (optional):** `public/heroes/<heroId>-thumb.webp` (recommended `160×160`)

Use lowercase file extensions. The manifest rebuilds automatically on npm run dev and npm run build. For a running dev server, refresh the manifest and check coverage with the following commands.

```powershell
npm run images:manifest
npm run images:missing
npm run images:contact-sheet
```
